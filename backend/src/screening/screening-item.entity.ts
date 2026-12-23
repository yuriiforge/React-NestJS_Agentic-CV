import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Application } from '../applications/application.entity.js';
import { Evaluation } from '../evaluations/evaluation.entity.js';
import { ScreeningRun } from './screening-run.entity.js';

export const ITEM_STATUSES = [
  'pending',
  'running',
  'succeeded',
  'failed',
  'skipped',
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

/** One application within a screening run, and how its evaluation went. */
@Entity('screening_items')
@Index(['runId', 'applicationId'], { unique: true })
export class ScreeningItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId: string;

  @ManyToOne(() => ScreeningRun, (run) => run.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'run_id' })
  run: ScreeningRun;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId: string;

  @ManyToOne(() => Application, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'application_id' })
  application: Application;

  /** Processing order within the run (oldest application first). */
  @Column({ type: 'integer' })
  ordinal: number;

  @Column({
    type: 'enum',
    enum: ITEM_STATUSES,
    enumName: 'screening_item_status',
    default: 'pending',
  })
  status: ItemStatus;

  @Column({ name: 'evaluation_id', type: 'uuid', nullable: true })
  evaluationId: string | null;

  @ManyToOne(() => Evaluation, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'evaluation_id' })
  evaluation: Evaluation | null;

  /** Why the evaluation failed or was skipped. */
  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt: Date | null;
}
