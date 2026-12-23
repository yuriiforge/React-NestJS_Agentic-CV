import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export const POSITION_STATUSES = ['open', 'closed'] as const;
export type PositionStatus = (typeof POSITION_STATUSES)[number];

/** A job opening that candidates apply to and the screening agent evaluates against. */
@Entity('positions')
@Index(['status', 'createdAt'])
export class Position {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  /** Requirements a candidate must meet. The evaluator checks each one for evidence. */
  @Column({ name: 'must_have', type: 'text', array: true })
  mustHave: string[];

  /** Requirements that raise the score but don't disqualify. */
  @Column({
    name: 'nice_to_have',
    type: 'text',
    array: true,
    default: () => "'{}'",
  })
  niceToHave: string[];

  @Column({ name: 'min_years_experience', type: 'smallint', default: 0 })
  minYearsExperience: number;

  @Column({ type: 'varchar', length: 200, default: 'Remote' })
  location: string;

  @Column({
    type: 'enum',
    enum: POSITION_STATUSES,
    enumName: 'position_status',
    default: 'open',
  })
  status: PositionStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
