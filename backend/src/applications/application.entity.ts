import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Position } from '../positions/position.entity.js';

/** One job in the candidate's history. Dates are "YYYY-MM"; endDate null = current job. */
export interface ExperienceEntry {
  title: string;
  company: string;
  startDate: string;
  endDate: string | null;
  description: string;
}

export interface EducationEntry {
  degree: string;
  institution: string;
  graduationYear: number | null;
}

/** A candidate's CV, submitted through the predefined form for one position. */
@Entity('applications')
// One application per candidate per position (email is stored lowercased).
@Index(['positionId', 'email'], { unique: true })
@Index(['positionId', 'submittedAt'])
export class Application {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'position_id', type: 'uuid' })
  positionId: string;

  @ManyToOne(() => Position, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'position_id' })
  position: Position;

  // --- Contact details (B12 hides these from the screening model) ---
  @Column({ name: 'full_name', type: 'varchar', length: 200 })
  fullName: string;

  @Column({ type: 'varchar', length: 320 })
  email: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  location: string | null;

  // --- CV ---
  @Column({ name: 'total_years_experience', type: 'smallint' })
  totalYearsExperience: number;

  @Column({ type: 'text', array: true })
  skills: string[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  experience: ExperienceEntry[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  education: EducationEntry[];

  @Column({ name: 'cover_letter', type: 'text', default: '' })
  coverLetter: string;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  links: string[];

  @CreateDateColumn({ name: 'submitted_at', type: 'timestamptz' })
  submittedAt: Date;
}
