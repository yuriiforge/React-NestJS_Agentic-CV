import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { uuidSchema } from '../applications/applications.schemas.js';
import { AiRoute } from '../security/security.decorators.js';
import { ScreeningService } from './screening.service.js';
import {
  rankingQuerySchema,
  startScreeningSchema,
  toScreeningRunResponse,
  type RankingQuery,
  type RankingResponse,
  type ScreeningRunResponse,
  type StartScreeningInput,
} from './screening.schemas.js';

@Controller()
export class ScreeningController {
  constructor(private readonly screening: ScreeningService) {}

  /**
   * Starts screening the position's applications in the background.
   * 202: poll GET /screening-runs/:id for progress. 409 if one is already running.
   */
  @AiRoute()
  @Post('positions/:positionId/screen')
  @HttpCode(HttpStatus.ACCEPTED)
  async start(
    @Param('positionId', { schema: uuidSchema }) positionId: string,
    @Body({ schema: startScreeningSchema }) body: StartScreeningInput,
  ): Promise<ScreeningRunResponse> {
    return toScreeningRunResponse(await this.screening.start(positionId, body));
  }

  @Get('positions/:positionId/screening-runs')
  async list(
    @Param('positionId', { schema: uuidSchema }) positionId: string,
  ): Promise<{ items: ScreeningRunResponse[] }> {
    const runs = await this.screening.listForPosition(positionId);
    return { items: runs.map(toScreeningRunResponse) };
  }

  @Get('screening-runs/:id')
  async findOne(
    @Param('id', { schema: uuidSchema }) id: string,
  ): Promise<ScreeningRunResponse> {
    return toScreeningRunResponse(await this.screening.findOne(id));
  }

  /** The position's candidates by their latest score from one evaluator; not yet evaluated last. */
  @Get('positions/:positionId/ranking')
  async ranking(
    @Param('positionId', { schema: uuidSchema }) positionId: string,
    @Query({ schema: rankingQuerySchema }) query: RankingQuery,
  ): Promise<RankingResponse> {
    return {
      positionId,
      evaluator: query.evaluator,
      items: await this.screening.ranking(positionId, query.evaluator),
    };
  }
}
