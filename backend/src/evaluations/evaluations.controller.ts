import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { uuidSchema } from '../applications/applications.schemas.js';
import { AiRoute } from '../security/security.decorators.js';
import { EvaluationsService } from './evaluations.service.js';
import {
  runEvaluationSchema,
  toEvaluationDetail,
  toEvaluationResponse,
  type EvaluationDetailResponse,
  type EvaluationListResponse,
  type RunEvaluationInput,
} from './evaluations.schemas.js';

@Controller()
export class EvaluationsController {
  constructor(private readonly evaluations: EvaluationsService) {}

  /**
   * Runs a new evaluation with Claude and returns it with its trace.
   * Takes seconds (single call) to a minute or more (agent).
   */
  @AiRoute()
  @Post('applications/:applicationId/evaluations')
  async evaluate(
    @Param('applicationId', { schema: uuidSchema }) applicationId: string,
    @Body({ schema: runEvaluationSchema }) body: RunEvaluationInput,
  ): Promise<EvaluationDetailResponse> {
    return toEvaluationDetail(
      await this.evaluations.evaluate(applicationId, body.evaluator),
    );
  }

  /** Past evaluations of the application, newest first (without traces). */
  @Get('applications/:applicationId/evaluations')
  async list(
    @Param('applicationId', { schema: uuidSchema }) applicationId: string,
  ): Promise<EvaluationListResponse> {
    const items = await this.evaluations.listForApplication(applicationId);
    return { items: items.map(toEvaluationResponse) };
  }

  /** One evaluation, with the agent's trace. */
  @Get('evaluations/:id')
  async findOne(
    @Param('id', { schema: uuidSchema }) id: string,
  ): Promise<EvaluationDetailResponse> {
    return toEvaluationDetail(await this.evaluations.findOne(id));
  }
}
