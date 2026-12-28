import {
  BeforeApplicationShutdown,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, QueryFailedError, Repository } from 'typeorm';
import { ApplicationsService } from '../applications/applications.service.js';
import {
  AuditService,
  DEFAULT_ACTOR,
  SYSTEM_ACTOR,
} from '../audit/audit.service.js';
import type { AppConfigService } from '../config/env.schema.js';
import { DecisionsService } from '../decisions/decisions.service.js';
import { EvaluationsService } from '../evaluations/evaluations.service.js';
import type { EvaluatorVersion } from '../evaluations/evaluations.schemas.js';
import { PositionsService } from '../positions/positions.service.js';
import { ScreeningItem } from './screening-item.entity.js';
import { ScreeningRun, type RunStatus } from './screening-run.entity.js';
import {
  rankApplications,
  type RankingEntry,
  type StartScreeningInput,
} from './screening.schemas.js';

const UNIQUE_VIOLATION = '23505';

/** The text of an HTTP error, as the API would answer it. */
function messageOf(error: unknown): string {
  if (error instanceof HttpException) {
    const body = error.getResponse();
    const message =
      typeof body === 'string' ? body : (body as { message?: unknown }).message;
    if (Array.isArray(message)) return message.join('; ');
    return typeof message === 'string' ? message : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Batch screening: evaluates a position's applications in the background, a
 * few at a time, recording each one's outcome. Runs live in this process: one
 * API instance is assumed (with several, use a job queue such as BullMQ).
 */
@Injectable()
export class ScreeningService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(ScreeningService.name);
  /** Runs this process is working on, by id. */
  private readonly active = new Map<string, Promise<void>>();
  private stopping = false;

  constructor(
    @InjectRepository(ScreeningRun)
    private readonly runs: Repository<ScreeningRun>,
    @InjectRepository(ScreeningItem)
    private readonly items: Repository<ScreeningItem>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly positions: PositionsService,
    private readonly applications: ApplicationsService,
    private readonly evaluations: EvaluationsService,
    @Inject(ConfigService) private readonly config: AppConfigService,
    private readonly audit: AuditService,
    private readonly decisions: DecisionsService,
  ) {}

  /** Creates a run for the position's pending applications and starts it in the background. */
  async start(
    positionId: string,
    input: StartScreeningInput,
  ): Promise<ScreeningRun> {
    if (this.stopping)
      throw new ServiceUnavailableException('The API is shutting down');
    await this.positions.findOne(positionId); // 404 if missing

    const applications = await this.applications.allForPosition(positionId);
    const done = input.rescreen
      ? new Map()
      : await this.evaluations.latestForPosition(positionId, input.evaluator);
    const todo = applications.filter((a) => !done.has(a.id));

    let run: ScreeningRun;
    try {
      run = await this.dataSource.transaction(async (manager) => {
        const created = await manager.save(
          manager.create(ScreeningRun, {
            positionId,
            evaluator: input.evaluator,
            maxCostUsd:
              input.maxCostUsd ??
              this.config.get('SCREENING_MAX_COST_USD', { infer: true }),
            // Nothing to do: the run is finished as soon as it exists.
            status: todo.length > 0 ? 'running' : 'completed',
            finishedAt: todo.length > 0 ? null : new Date(),
          }),
        );
        if (todo.length > 0) {
          await manager.insert(
            ScreeningItem,
            todo.map((a, ordinal) => ({
              runId: created.id,
              applicationId: a.id,
              ordinal,
            })),
          );
        }
        return created;
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException(
          'A screening run is already in progress for this position',
        );
      }
      throw error;
    }

    await this.audit.record({
      action: 'screening.started',
      actor: DEFAULT_ACTOR,
      positionId,
      subjectId: run.id,
      details: {
        evaluator: input.evaluator,
        rescreen: input.rescreen,
        applications: todo.length,
        maxCostUsd: run.maxCostUsd,
      },
    });
    // The answer shows the run as created; read it before the work can change it.
    const created = await this.findOne(run.id);
    if (run.status === 'running') this.launch(run);
    this.logger.log(
      `Screening run ${run.id} for position ${positionId}: ${todo.length} application(s)`,
    );
    return created;
  }

  async findOne(id: string): Promise<ScreeningRun> {
    const run = await this.runs.findOne({
      where: { id },
      relations: { items: { application: true, evaluation: true } },
    });
    if (!run) throw new NotFoundException(`Screening run ${id} not found`);
    return run;
  }

  /** Runs of a position, newest first. */
  async listForPosition(positionId: string): Promise<ScreeningRun[]> {
    await this.positions.findOne(positionId);
    return this.runs.find({
      where: { positionId },
      relations: { items: { application: true, evaluation: true } },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
  }

  async ranking(
    positionId: string,
    evaluator: EvaluatorVersion,
  ): Promise<RankingEntry[]> {
    await this.positions.findOne(positionId);
    const [applications, latest, decisions] = await Promise.all([
      this.applications.allForPosition(positionId),
      this.evaluations.latestForPosition(positionId, evaluator),
      this.decisions.latestForPosition(positionId),
    ]);
    return rankApplications(applications, latest, decisions);
  }

  /** Resolves when this process has finished working on the run (for tests and shutdown). */
  async waitFor(runId: string): Promise<void> {
    await this.active.get(runId);
  }

  /**
   * Marks runs left "running" by a previous process (a crash or a hard stop)
   * as interrupted. Called from main.ts before the API listens, not from a
   * lifecycle hook: CLIs that boot the app (seed) must not touch live runs.
   */
  async recoverInterruptedRuns(): Promise<number> {
    const stale = await this.runs.find({
      where: { status: 'running' },
      select: { id: true },
    });
    for (const { id } of stale) {
      if (this.active.has(id)) continue;
      await this.finish(
        id,
        'interrupted',
        'The run was interrupted by a restart',
      );
    }
    if (stale.length > 0)
      this.logger.warn(
        `Marked ${stale.length} unfinished screening run(s) as interrupted`,
      );
    return stale.length;
  }

  /** On shutdown: start no new evaluations, let the ones in flight finish and be saved. */
  async beforeApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await Promise.allSettled(this.active.values());
  }

  private launch(run: ScreeningRun): void {
    const work = this.process(run)
      .catch(async (error: unknown) => {
        this.logger.error(
          `Screening run ${run.id} crashed: ${messageOf(error)}`,
        );
        await this.finish(
          run.id,
          'interrupted',
          `The run stopped on an error: ${messageOf(error)}`,
        ).catch(() => {});
      })
      .finally(() => this.active.delete(run.id));
    this.active.set(run.id, work);
  }

  private async process(run: ScreeningRun): Promise<void> {
    const queue = await this.items.find({
      where: { runId: run.id, status: 'pending' },
      order: { ordinal: 'ASC' },
    });
    const concurrency = this.config.get('SCREENING_CONCURRENCY', {
      infer: true,
    });
    let spentUsd = 0;
    let stop: { status: RunStatus; reason: string } | null = null;

    const worker = async () => {
      while (queue.length > 0 && !stop) {
        if (this.stopping) {
          stop = {
            status: 'interrupted',
            reason: 'The API shut down before this application was evaluated',
          };
          return;
        }
        if (spentUsd >= run.maxCostUsd) {
          stop = {
            status: 'budget_exceeded',
            reason: `The run's budget of $${run.maxCostUsd} was spent`,
          };
          return;
        }
        const item = queue.shift()!;
        await this.items.update(item.id, {
          status: 'running',
          startedAt: new Date(),
        });
        try {
          const evaluation = await this.evaluations.evaluate(
            item.applicationId,
            run.evaluator as EvaluatorVersion,
            { actor: SYSTEM_ACTOR, screeningRunId: run.id },
          );
          // An unknown price counts as 0: the budget only covers models with known prices.
          spentUsd += evaluation.costUsd ?? 0;
          await this.items.update(item.id, {
            status: 'succeeded',
            evaluationId: evaluation.id,
            finishedAt: new Date(),
          });
        } catch (error) {
          await this.items.update(item.id, {
            status: 'failed',
            error: messageOf(error),
            finishedAt: new Date(),
          });
          // Claude can't be used right now (not configured, rate limited): the rest would fail the same way.
          if (error instanceof ServiceUnavailableException) {
            stop = { status: 'failed', reason: `Stopped: ${messageOf(error)}` };
          }
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, queue.length) }, worker),
    );

    const outcome: { status: RunStatus; reason: string } = stop ?? {
      status: 'completed',
      reason: '',
    };
    await this.finish(run.id, outcome.status, outcome.reason, spentUsd);
    this.logger.log(
      `Screening run ${run.id} ${outcome.status}, about $${Math.round(spentUsd * 1e4) / 1e4} spent`,
    );
  }

  /** Ends a run: items not started are skipped with the reason. */
  private async finish(
    runId: string,
    status: RunStatus,
    reason: string,
    spentUsd: number | null = null,
  ): Promise<void> {
    const now = new Date();
    await this.items.update(
      { runId, status: In(['pending', 'running']) },
      { status: 'skipped', error: reason || 'Not evaluated', finishedAt: now },
    );
    await this.runs.update(runId, { status, finishedAt: now });
    const run = await this.runs.findOne({
      where: { id: runId },
      select: { id: true, positionId: true },
    });
    await this.audit.record({
      action: 'screening.finished',
      actor: SYSTEM_ACTOR,
      positionId: run?.positionId ?? null,
      subjectId: runId,
      details: {
        status,
        reason,
        spentUsd: spentUsd === null ? null : Math.round(spentUsd * 1e6) / 1e6,
      },
    });
  }
}
