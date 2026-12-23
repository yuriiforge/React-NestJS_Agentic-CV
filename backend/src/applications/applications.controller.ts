import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApplicationsService } from './applications.service.js';
import {
  createApplicationSchema,
  listApplicationsQuerySchema,
  toApplicationResponse,
  toApplicationSummary,
  uuidSchema,
  type ApplicationListResponse,
  type ApplicationResponse,
  type CreateApplicationInput,
  type ListApplicationsQuery,
} from './applications.schemas.js';

@Controller()
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  /** A candidate applies to a position by submitting the CV form. */
  @Post('positions/:positionId/applications')
  async create(
    @Param('positionId', { schema: uuidSchema }) positionId: string,
    @Body({ schema: createApplicationSchema }) body: CreateApplicationInput,
  ): Promise<ApplicationResponse> {
    return toApplicationResponse(
      await this.applications.create(positionId, body),
    );
  }

  /** The candidates for one position, newest first. */
  @Get('positions/:positionId/applications')
  async listForPosition(
    @Param('positionId', { schema: uuidSchema }) positionId: string,
    @Query({ schema: listApplicationsQuerySchema })
    query: ListApplicationsQuery,
  ): Promise<ApplicationListResponse> {
    const { items, total } = await this.applications.listForPosition(
      positionId,
      query,
    );
    return {
      items: items.map(toApplicationSummary),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  @Get('applications/:id')
  async findOne(
    @Param('id', { schema: uuidSchema }) id: string,
  ): Promise<ApplicationResponse> {
    return toApplicationResponse(await this.applications.findOne(id));
  }
}
