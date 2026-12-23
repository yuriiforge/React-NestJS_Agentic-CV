import { Controller, Get, Param, Post } from '@nestjs/common';
import { uuidSchema } from '../applications/applications.schemas.js';
import { EvaluationsService } from './evaluations.service.js';
import {
  toEvaluationResponse,
  type EvaluationListResponse,
  type EvaluationResponse,
} from './evaluations.schemas.js';

@Controller('applications/:applicationId/evaluations')
export class EvaluationsController {
  constructor(private readonly evaluations: EvaluationsService) {}

  /** Runs a new evaluation with Claude (takes seconds) and returns it. */
  @Post()
  async evaluate(
    @Param('applicationId', { schema: uuidSchema }) applicationId: string,
  ): Promise<EvaluationResponse> {
    return toEvaluationResponse(await this.evaluations.evaluate(applicationId));
  }

  /** Past evaluations of the application, newest first. */
  @Get()
  async list(
    @Param('applicationId', { schema: uuidSchema }) applicationId: string,
  ): Promise<EvaluationListResponse> {
    const items = await this.evaluations.listForApplication(applicationId);
    return { items: items.map(toEvaluationResponse) };
  }
}
