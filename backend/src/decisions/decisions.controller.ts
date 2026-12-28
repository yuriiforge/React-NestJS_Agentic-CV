import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { uuidSchema } from '../applications/applications.schemas.js';
import {
  recordDecisionSchema,
  toDecisionResponse,
  type DecisionListResponse,
  type DecisionResponse,
  type RecordDecisionInput,
} from './decisions.schemas.js';
import { DecisionsService } from './decisions.service.js';

@Controller('applications/:applicationId/decisions')
export class DecisionsController {
  constructor(private readonly decisions: DecisionsService) {}

  /** A recruiter advances or rejects the candidate. */
  @Post()
  async record(
    @Param('applicationId', { schema: uuidSchema }) applicationId: string,
    @Body({ schema: recordDecisionSchema }) body: RecordDecisionInput,
  ): Promise<DecisionResponse> {
    return toDecisionResponse(await this.decisions.record(applicationId, body));
  }

  /** The decision history, newest (current) first. */
  @Get()
  async list(
    @Param('applicationId', { schema: uuidSchema }) applicationId: string,
  ): Promise<DecisionListResponse> {
    const items = await this.decisions.listForApplication(applicationId);
    return { items: items.map(toDecisionResponse) };
  }
}
