import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Position } from '../positions/position.entity.js';
import { ScreeningItem } from './screening-item.entity.js';

/**
 * completed: every application was evaluated (some may have failed).
 * budget_exceeded: stopped starting evaluations once the budget was spent.
 * failed: stopped because Claude can't be used (not configured, rate limited).
 * interrupted: the app stopped or restarted mid-run.
 */
export const RUN_STATUSES = [
  'running',
  'completed',
  'budget_exceeded',
  'failed',
  'interrupted',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** Postgres returns numeric as a string. */
const numeric = {
  to: (value: number) => value,
  from: (value: string) => Number(value),
};

/** One batch evaluation of a position's applications. */
@Entity('screening_runs')
@Index(['positionId', 'createdAt'])
// At most one running run per position, enforced by Postgres (two parallel
// POSTs can't both start one). Finished runs don't count.
@Index('UQ_screening_runs_one_running_per_position', ['positionId'], {
  unique: true,
  where: `"status" = 'running'`,
})
export class ScreeningRun {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'position_id', type: 'uuid' })
  positionId: string;

  @ManyToOne(() => Position, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'position_id' })
  position: Position;

  @Column({ type: 'varchar', length: 50 })
  evaluator: string;

  @Column({
    type: 'enum',
    enum: RUN_STATUSES,
    enumName: 'screening_run_status',
    default: 'running',
  })
  status: RunStatus;

  /** No new evaluation starts once the run's estimated cost reaches this. */
  @Column({
    name: 'max_cost_usd',
    type: 'numeric',
    precision: 10,
    scale: 4,
    transformer: numeric,
  })
  maxCostUsd: number;

  @OneToMany(() => ScreeningItem, (item) => item.run)
  items: ScreeningItem[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt: Date | null;
}
