import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type ValueTransformer,
} from 'typeorm';
import { Application } from '../applications/application.entity.js';
import type { TokenUsage } from '../llm/llm.pricing.js';
import {
  VERDICTS,
  type RequirementAssessment,
  type Verdict,
} from './evaluation-output.schema.js';
import type { AgentStep } from './evaluator.js';

/** Postgres returns numeric as a string, to keep precision; costs are small enough for a number. */
const numericToNumber: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

/**
 * One screening of one application. An application can be evaluated many times
 * (by different evaluator versions or after a prompt change); all runs are kept.
 */
@Entity('evaluations')
@Index(['applicationId', 'createdAt'])
export class Evaluation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId: string;

  @ManyToOne(() => Application, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'application_id' })
  application: Application;

  /** Which evaluator (and prompt version) produced this, e.g. "single-call-v1". */
  @Column({ type: 'varchar', length: 50 })
  evaluator: string;

  /** The model that answered: differs from the configured one after a fallback. */
  @Column({ type: 'varchar', length: 100 })
  model: string;

  @Column({ type: 'enum', enum: VERDICTS, enumName: 'evaluation_verdict' })
  verdict: Verdict;

  /** 0-100. */
  @Column({ type: 'smallint' })
  score: number;

  @Column({ type: 'text' })
  summary: string;

  /** One assessment per position requirement, in the position's order. */
  @Column({ type: 'jsonb' })
  requirements: RequirementAssessment[];

  @Column({ type: 'text', array: true })
  concerns: string[];

  @Column({ name: 'interview_questions', type: 'text', array: true })
  interviewQuestions: string[];

  @Column({ type: 'jsonb' })
  usage: TokenUsage;

  /** Estimated USD; null if the model has no known price. */
  @Column({
    name: 'cost_usd',
    type: 'numeric',
    precision: 10,
    scale: 6,
    nullable: true,
    transformer: numericToNumber,
  })
  costUsd: number | null;

  @Column({ name: 'duration_ms', type: 'integer' })
  durationMs: number;

  /** The agent's turns and tool calls; null for evaluators without a loop. */
  @Column({ type: 'jsonb', nullable: true })
  trace: AgentStep[] | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
