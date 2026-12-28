import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Application } from '../applications/application.entity.js';
import { Evaluation } from '../evaluations/evaluation.entity.js';

export const DECISIONS = ['advance', 'reject'] as const;
export type DecisionKind = (typeof DECISIONS)[number];

/**
 * A person's decision on an application. The AI only advises: this is the
 * record of what a recruiter actually decided. A new decision doesn't replace
 * an old one; the newest is the current one, and the rest are the history.
 */
@Entity('decisions')
@Index(['applicationId', 'createdAt'])
export class Decision {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId: string;

  @ManyToOne(() => Application, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'application_id' })
  application: Application;

  @Column({ type: 'enum', enum: DECISIONS, enumName: 'decision_kind' })
  decision: DecisionKind;

  @Column({ type: 'text', default: '' })
  reason: string;

  @Column({ name: 'decided_by', type: 'varchar', length: 100 })
  decidedBy: string;

  /** The evaluation the recruiter looked at, if any. */
  @Column({ name: 'evaluation_id', type: 'uuid', nullable: true })
  evaluationId: string | null;

  @ManyToOne(() => Evaluation, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'evaluation_id' })
  evaluation: Evaluation | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
