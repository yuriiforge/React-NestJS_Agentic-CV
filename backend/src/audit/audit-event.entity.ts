import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Everything the audit log records. */
export const AUDIT_ACTIONS = [
  'position.created',
  'application.submitted',
  'evaluation.created',
  'evaluation.failed',
  'screening.started',
  'screening.finished',
  'decision.recorded',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Flat values only: a reader shouldn't need to dig, and it keeps the jsonb simple. */
export type AuditDetails = Record<string, string | number | boolean | null>;

/**
 * One thing that happened, kept as history: who did what to which position
 * or application, and when. No foreign keys on purpose, so the record
 * outlives what it describes; rows are only ever inserted.
 */
@Entity('audit_events')
@Index(['positionId', 'createdAt'])
@Index(['applicationId', 'createdAt'])
export class AuditEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 50 })
  action: AuditAction;

  /** Who: "recruiter" (or the name they gave) for API calls, "system" for batch work. */
  @Column({ type: 'varchar', length: 100 })
  actor: string;

  @Column({ name: 'position_id', type: 'uuid', nullable: true })
  positionId: string | null;

  @Column({ name: 'application_id', type: 'uuid', nullable: true })
  applicationId: string | null;

  /** The evaluation, screening run or decision the event is about, if any. */
  @Column({ name: 'subject_id', type: 'uuid', nullable: true })
  subjectId: string | null;

  /** What a reader needs without joining: verdict, score, cost, reason... */
  @Column({ type: 'jsonb', default: () => "'{}'" })
  details: AuditDetails;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
