import Anthropic from '@anthropic-ai/sdk';
import {
  BadGatewayException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApplicationsService } from '../applications/applications.service.js';
import { AuditService, DEFAULT_ACTOR } from '../audit/audit.service.js';
import type { AppConfigService } from '../config/env.schema.js';
import { resolveLlmMode } from '../llm/llm-mode.js';
import { PositionsService } from '../positions/positions.service.js';
import { AgentEvaluator } from './agent/agent.evaluator.js';
import { Evaluation } from './evaluation.entity.js';
import {
  DEFAULT_EVALUATOR,
  type EvaluatorVersion,
} from './evaluations.schemas.js';
import { EvaluationFailedError, type Evaluator } from './evaluator.js';
import { SingleCallEvaluator } from './single-call.evaluator.js';

/** Who asked for an evaluation, for the audit log. */
export interface EvaluationContext {
  actor?: string;
  /** Set when the evaluation is part of a batch run. */
  screeningRunId?: string;
}

@Injectable()
export class EvaluationsService {
  private readonly logger = new Logger(EvaluationsService.name);
  private readonly evaluators: Record<EvaluatorVersion, Evaluator>;

  constructor(
    @InjectRepository(Evaluation)
    private readonly evaluations: Repository<Evaluation>,
    private readonly applications: ApplicationsService,
    private readonly positions: PositionsService,
    singleCall: SingleCallEvaluator,
    agent: AgentEvaluator,
    private readonly audit: AuditService,
    @Inject(ConfigService) private readonly config: AppConfigService,
  ) {
    this.evaluators = { 'single-call-v1': singleCall, 'agent-v1': agent };
  }

  /** Screens one application against its position with Claude and stores the result. */
  async evaluate(
    applicationId: string,
    version: EvaluatorVersion = DEFAULT_EVALUATOR,
    context: EvaluationContext = {},
  ): Promise<Evaluation> {
    const application = await this.applications.findOne(applicationId); // 404 if missing
    const position = await this.positions.findOne(application.positionId);
    const audit = {
      actor: context.actor ?? DEFAULT_ACTOR,
      positionId: position.id,
      applicationId,
    };

    let draft;
    try {
      await this.checkDailyBudget();
      draft = await this.evaluators[version].evaluate(position, application);
    } catch (error) {
      const httpError = this.toHttpError(error, applicationId);
      await this.audit.record({
        ...audit,
        action: 'evaluation.failed',
        subjectId: context.screeningRunId ?? null,
        details: {
          evaluator: version,
          error:
            httpError instanceof Error ? httpError.message : String(httpError),
          screeningRunId: context.screeningRunId ?? null,
        },
      });
      throw httpError;
    }

    this.logger.log(
      `Evaluated application ${applicationId} with ${draft.evaluator}: ${draft.verdict} (${draft.score}) ` +
        `by ${draft.model}, ${draft.trace ? `${draft.trace.length} steps, ` : ''}` +
        `${draft.durationMs} ms, $${draft.costUsd ?? '?'}`,
    );
    // A new entity, so save() is a plain INSERT; it returns the generated id and createdAt.
    const saved = await this.evaluations.save(
      this.evaluations.create({ ...draft, applicationId }),
    );
    await this.audit.record({
      ...audit,
      action: 'evaluation.created',
      subjectId: saved.id,
      details: {
        evaluator: saved.evaluator,
        model: saved.model,
        verdict: saved.verdict,
        score: saved.score,
        costUsd: saved.costUsd,
        screeningRunId: context.screeningRunId ?? null,
      },
    });
    return saved;
  }

  /** Every evaluation of one application, newest first. */
  async listForApplication(applicationId: string): Promise<Evaluation[]> {
    await this.applications.findOne(applicationId); // 404 for an unknown application, not an empty list
    return this.evaluations.find({
      where: { applicationId },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
  }

  /** For each application of the position: its newest evaluation by this evaluator, if any. */
  async latestForPosition(
    positionId: string,
    evaluator: EvaluatorVersion,
  ): Promise<Map<string, Evaluation>> {
    const latest = await this.evaluations
      .createQueryBuilder('e')
      .where(
        `e.id IN (
          SELECT DISTINCT ON (ev.application_id) ev.id
          FROM evaluations ev
          JOIN applications ap ON ap.id = ev.application_id
          WHERE ap.position_id = :positionId AND ev.evaluator = :evaluator
          ORDER BY ev.application_id, ev.created_at DESC, ev.id
        )`,
        { positionId, evaluator },
      )
      .getMany();
    return new Map(latest.map((e) => [e.applicationId, e]));
  }

  async findOne(id: string): Promise<Evaluation> {
    const evaluation = await this.evaluations.findOneBy({ id });
    if (!evaluation) throw new NotFoundException(`Evaluation ${id} not found`);
    return evaluation;
  }

  /**
   * LLM_DAILY_BUDGET_USD: refuse new evaluations once the stored ones of the
   * last 24 hours cost that much. Approximate: evaluations already running
   * finish, and failed runs aren't stored. A 503 also stops a screening run.
   */
  private async checkDailyBudget(): Promise<void> {
    const { config } = this;
    const budget = config.get('LLM_DAILY_BUDGET_USD', { infer: true });
    // Demo answers cost nothing real.
    if (budget === undefined || resolveLlmMode(config) === 'mock') {
      return;
    }
    const row = await this.evaluations
      .createQueryBuilder('e')
      .select('COALESCE(SUM(e.cost_usd), 0)', 'spent')
      .where("e.created_at > now() - interval '24 hours'")
      .getRawOne<{ spent: string }>();
    const spent = Number(row?.spent ?? 0);
    if (spent >= budget) {
      throw new ServiceUnavailableException(
        `The daily AI budget is used up ($${spent.toFixed(2)} of $${budget.toFixed(2)} in the last 24 hours). Try again tomorrow.`,
      );
    }
  }

  /** Claude problems become 502 (a bad answer) or 503 (can't reach or use Claude right now). */
  private toHttpError(error: unknown, applicationId: string): unknown {
    if (error instanceof HttpException) return error;
    this.logger.warn(
      `Evaluation of application ${applicationId} failed: ${String(error)}`,
    );
    if (error instanceof EvaluationFailedError && error.trace) {
      // A failed agent run isn't stored; its steps go to the log for debugging.
      const steps = error.trace.map(
        (s) =>
          `#${s.step} ${s.stopReason}: ${s.toolCalls.map((c) => `${c.name}${c.isError ? '(rejected)' : ''}`).join(', ') || 'no tools'}`,
      );
      this.logger.warn(`Agent steps: ${steps.join(' | ')}`);
    }

    if (error instanceof EvaluationFailedError) {
      return new BadGatewayException(error.message);
    }
    if (error instanceof Anthropic.CredentialsError) {
      return new ServiceUnavailableException(
        "Claude is not configured: set ANTHROPIC_API_KEY (in backend/.env locally, in the service's environment when deployed), or LLM_MODE=mock for a demo without Claude",
      );
    }
    if (
      error instanceof Anthropic.AuthenticationError ||
      error instanceof Anthropic.PermissionDeniedError
    ) {
      return new ServiceUnavailableException(
        'Claude rejected the configured credentials',
      );
    }
    if (error instanceof Anthropic.RateLimitError) {
      return new ServiceUnavailableException(
        'Claude rate limit reached: try again shortly',
      );
    }
    if (error instanceof Anthropic.APIError) {
      return new BadGatewayException(
        `Claude API error${error.status ? ` (${error.status})` : ''}`,
      );
    }
    return error;
  }
}
