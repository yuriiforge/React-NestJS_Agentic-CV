import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { PositionsService } from './positions.service.js';
import {
  createPositionSchema,
  listPositionsQuerySchema,
  positionIdSchema,
  toPositionResponse,
  type CreatePositionInput,
  type ListPositionsQuery,
  type PositionListResponse,
  type PositionResponse,
} from './positions.schemas.js';

@Controller('positions')
export class PositionsController {
  constructor(private readonly positions: PositionsService) {}

  @Post()
  async create(
    @Body({ schema: createPositionSchema }) body: CreatePositionInput,
  ): Promise<PositionResponse> {
    return toPositionResponse(await this.positions.create(body));
  }

  @Get()
  async list(
    @Query({ schema: listPositionsQuerySchema }) query: ListPositionsQuery,
  ): Promise<PositionListResponse> {
    const { items, total } = await this.positions.list(query);
    return {
      items: items.map(toPositionResponse),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  @Get(':id')
  async findOne(
    @Param('id', { schema: positionIdSchema }) id: string,
  ): Promise<PositionResponse> {
    return toPositionResponse(await this.positions.findOne(id));
  }
}
