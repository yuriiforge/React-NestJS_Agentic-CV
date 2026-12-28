import { Controller, Get, Query } from '@nestjs/common';
import {
  listAuditEventsQuerySchema,
  toAuditEventResponse,
  type AuditEventListResponse,
  type ListAuditEventsQuery,
} from './audit.schemas.js';
import { AuditService } from './audit.service.js';

@Controller('audit-events')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  /** The history, newest first: `?positionId`, `?applicationId`, `?action`, `?limit&offset`. */
  @Get()
  async list(
    @Query({ schema: listAuditEventsQuerySchema }) query: ListAuditEventsQuery,
  ): Promise<AuditEventListResponse> {
    const { items, total } = await this.audit.list(query);
    return {
      items: items.map(toAuditEventResponse),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }
}
