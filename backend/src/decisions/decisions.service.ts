import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ApplicationsService } from '../applications/applications.service.js';
import { AuditService } from '../audit/audit.service.js';
import { EvaluationsService } from '../evaluations/evaluations.service.js';
import { Decision } from './decision.entity.js';
import {
  followsVerdict,
  type RecordDecisionInput,
} from './decisions.schemas.js';

@Injectable()
export class DecisionsService {
  constructor(
    @InjectRepository(Decision)
    private readonly decisions: Repository<Decision>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly applications: ApplicationsService,
    private readonly evaluations: EvaluationsService,
    private readonly audit: AuditService,
  ) {}

  /** Records a recruiter's decision, and its audit event in the same transaction. */
  async record(
    applicationId: string,
    input: RecordDecisionInput,
  ): Promise<Decision> {
    const application = await this.applications.findOne(applicationId); // 404
    const evaluation = input.evaluationId
      ? await this.evaluations.findOne(input.evaluationId) // 404
      : null;
    if (evaluation && evaluation.applicationId !== applicationId) {
      throw new BadRequestException(
        'evaluationId: the evaluation belongs to another application',
      );
    }

    const id = await this.dataSource.transaction(async (manager) => {
      const saved = await manager.save(
        manager.create(Decision, { ...input, applicationId }),
      );
      await this.audit.record(
        {
          action: 'decision.recorded',
          actor: input.decidedBy,
          positionId: application.positionId,
          applicationId,
          subjectId: saved.id,
          details: {
            decision: input.decision,
            reason: input.reason,
            evaluationId: evaluation?.id ?? null,
            verdict: evaluation?.verdict ?? null,
            score: evaluation?.score ?? null,
            followsVerdict: evaluation
              ? followsVerdict(input.decision, evaluation.verdict)
              : null,
          },
        },
        manager,
      );
      return saved.id;
    });
    return this.decisions.findOneOrFail({
      where: { id },
      relations: { evaluation: true },
    });
  }

  /** Every decision on the application, newest first: the first is the current one. */
  async listForApplication(applicationId: string): Promise<Decision[]> {
    await this.applications.findOne(applicationId); // 404
    return this.decisions.find({
      where: { applicationId },
      relations: { evaluation: true },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
  }

  /** For each application of the position that has one: its newest decision. */
  async latestForPosition(positionId: string): Promise<Map<string, Decision>> {
    const latest = await this.decisions
      .createQueryBuilder('d')
      .where(
        `d.id IN (
          SELECT DISTINCT ON (dc.application_id) dc.id
          FROM decisions dc
          JOIN applications ap ON ap.id = dc.application_id
          WHERE ap.position_id = :positionId
          ORDER BY dc.application_id, dc.created_at DESC, dc.id
        )`,
        { positionId },
      )
      .getMany();
    return new Map(latest.map((d) => [d.applicationId, d]));
  }
}
