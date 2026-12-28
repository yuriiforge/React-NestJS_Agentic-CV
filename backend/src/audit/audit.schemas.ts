import { z } from 'zod';
import {
  AUDIT_ACTIONS,
  type AuditDetails,
  type AuditEvent,
} from './audit-event.entity.js';

export const listAuditEventsQuerySchema = z.object({
  positionId: z.uuid().optional(),
  applicationId: z.uuid().optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListAuditEventsQuery = z.infer<typeof listAuditEventsQuerySchema>;

export interface AuditEventResponse {
  id: string;
  action: string;
  actor: string;
  positionId: string | null;
  applicationId: string | null;
  subjectId: string | null;
  details: AuditDetails;
  createdAt: string;
}

export interface AuditEventListResponse {
  items: AuditEventResponse[];
  total: number;
  limit: number;
  offset: number;
}

export function toAuditEventResponse(e: AuditEvent): AuditEventResponse {
  return {
    id: e.id,
    action: e.action,
    actor: e.actor,
    positionId: e.positionId,
    applicationId: e.applicationId,
    subjectId: e.subjectId,
    details: e.details,
    createdAt: e.createdAt.toISOString(),
  };
}
