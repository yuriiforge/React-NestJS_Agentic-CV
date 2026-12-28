import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type EntityManager } from 'typeorm';
import {
  AuditEvent,
  type AuditAction,
  type AuditDetails,
} from './audit-event.entity.js';
import type { ListAuditEventsQuery } from './audit.schemas.js';

export interface AuditEntry {
  action: AuditAction;
  actor: string;
  positionId?: string | null;
  applicationId?: string | null;
  subjectId?: string | null;
  details?: AuditDetails;
}

/** Actor of work the app does on its own (batch screening). */
export const SYSTEM_ACTOR = 'system';
/** Actor of API calls: there are no user accounts yet. */
export const DEFAULT_ACTOR = 'recruiter';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditEvent)
    private readonly events: Repository<AuditEvent>,
  ) {}

  /**
   * Records an event. Pass the transaction's manager when the event must
   * exist exactly when the change does (a decision); otherwise it is written
   * after the change, and a failure to write it is logged, never thrown, so
   * the audit log can't break the action it describes.
   */
  async record(entry: AuditEntry, manager?: EntityManager): Promise<void> {
    const row = {
      action: entry.action,
      actor: entry.actor,
      positionId: entry.positionId ?? null,
      applicationId: entry.applicationId ?? null,
      subjectId: entry.subjectId ?? null,
      details: entry.details ?? {},
    };
    if (manager) {
      await manager.insert(AuditEvent, row);
      return;
    }
    try {
      await this.events.insert(row);
    } catch (error) {
      this.logger.error(
        `Could not record audit event ${entry.action}: ${String(error)}`,
      );
    }
  }

  /** Newest first. */
  async list(
    query: ListAuditEventsQuery,
  ): Promise<{ items: AuditEvent[]; total: number }> {
    const where = {
      ...(query.positionId ? { positionId: query.positionId } : {}),
      ...(query.applicationId ? { applicationId: query.applicationId } : {}),
      ...(query.action ? { action: query.action } : {}),
    };
    const [items, total] = await this.events.findAndCount({
      where,
      order: { createdAt: 'DESC', id: 'ASC' },
      take: query.limit,
      skip: query.offset,
    });
    return { items, total };
  }
}
