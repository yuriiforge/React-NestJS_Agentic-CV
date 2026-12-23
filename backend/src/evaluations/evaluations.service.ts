import Anthropic from '@anthropic-ai/sdk';
import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApplicationsService } from '../applications/applications.service.js';
import { PositionsService } from '../positions/positions.service.js';
import { Evaluation } from './evaluation.entity.js';
import {
  EvaluationFailedError,
  SingleCallEvaluator,
} from './single-call.evaluator.js';

@Injectable()
export class EvaluationsService {
  private readonly logger = new Logger(EvaluationsService.name);

  constructor(
    @InjectRepository(Evaluation)
    private readonly evaluations: Repository<Evaluation>,
    private readonly applications: ApplicationsService,
    private readonly positions: PositionsService,
    private readonly evaluator: SingleCallEvaluator,
  ) {}

  /** Screens one application against its position with Claude and stores the result. */
  async evaluate(applicationId: string): Promise<Evaluation> {
    const application = await this.applications.findOne(applicationId); // 404 if missing
    const position = await this.positions.findOne(application.positionId);

    let draft;
    try {
      draft = await this.evaluator.evaluate(position, application);
    } catch (error) {
      throw this.toHttpError(error, applicationId);
    }

    this.logger.log(
      `Evaluated application ${applicationId}: ${draft.verdict} (${draft.score}) by ${draft.model}, ` +
        `${draft.durationMs} ms, $${draft.costUsd ?? '?'}`,
    );
    const result = await this.evaluations.insert(
      this.evaluations.create({ ...draft, applicationId }),
    );
    return this.evaluations.findOneByOrFail({
      id: (result.identifiers[0] as { id: string }).id,
    });
  }

  /** Every evaluation of one application, newest first. */
  async listForApplication(applicationId: string): Promise<Evaluation[]> {
    await this.applications.findOne(applicationId); // 404 for an unknown application, not an empty list
    return this.evaluations.find({
      where: { applicationId },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
  }

  /** Claude problems become 502 (a bad answer) or 503 (can't reach or use Claude right now). */
  private toHttpError(error: unknown, applicationId: string): unknown {
    if (error instanceof HttpException) return error;
    this.logger.warn(
      `Evaluation of application ${applicationId} failed: ${String(error)}`,
    );

    if (error instanceof EvaluationFailedError) {
      return new BadGatewayException(error.message);
    }
    if (error instanceof Anthropic.CredentialsError) {
      return new ServiceUnavailableException(
        'Claude is not configured: set ANTHROPIC_API_KEY in backend/.env (or run `ant auth login` on the host)',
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
