import { z } from 'zod';
import type {
  Application,
  EducationEntry,
  ExperienceEntry,
} from './application.entity.js';

/** "YYYY-MM" with a real month. */
const yearMonth = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected a date as YYYY-MM');

/** Today as "YYYY-MM", for "not in the future" checks. */
function currentYearMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

const experienceEntrySchema = z
  .strictObject({
    title: z.string().trim().min(1).max(200),
    company: z.string().trim().min(1).max(200),
    startDate: yearMonth,
    /** null (or omitted) means the candidate still works there. */
    endDate: yearMonth.nullable().default(null),
    description: z.string().trim().max(3000).default(''),
  })
  // "YYYY-MM" strings compare correctly as text.
  .refine((e) => e.startDate <= currentYearMonth(), {
    message: 'startDate cannot be in the future',
    path: ['startDate'],
  })
  .refine((e) => e.endDate === null || e.endDate >= e.startDate, {
    message: 'endDate cannot be before startDate',
    path: ['endDate'],
  })
  .refine((e) => e.endDate === null || e.endDate <= currentYearMonth(), {
    message: 'endDate cannot be in the future (use null for a current job)',
    path: ['endDate'],
  });

const educationEntrySchema = z.strictObject({
  degree: z.string().trim().min(1).max(200),
  institution: z.string().trim().min(1).max(200),
  graduationYear: z.number().int().min(1950).max(2100).nullable().default(null),
});

const skill = z.string().trim().min(1).max(100);

/** The predefined CV form. Unknown fields are rejected. */
export const createApplicationSchema = z.strictObject({
  fullName: z.string().trim().min(1).max(200),
  // Lowercased so the unique (position, email) index catches "A@x.com" vs "a@x.com".
  email: z.string().trim().toLowerCase().pipe(z.email().max(320)),
  phone: z.string().trim().min(3).max(50).nullable().default(null),
  location: z.string().trim().min(1).max(200).nullable().default(null),

  totalYearsExperience: z.number().int().min(0).max(60),
  skills: z
    .array(skill)
    .min(1)
    .max(50)
    .refine(
      (list) => new Set(list.map((s) => s.toLowerCase())).size === list.length,
      {
        message: 'Skills must be unique',
      },
    ),
  experience: z.array(experienceEntrySchema).max(20).default([]),
  education: z.array(educationEntrySchema).max(10).default([]),
  coverLetter: z.string().trim().max(5000).default(''),
  links: z
    .array(z.url({ protocol: /^https?$/ }).max(500))
    .max(5)
    .default([]),
});
export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;

export const listApplicationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;

export const uuidSchema = z.uuid();

// ---- Responses (never the entity itself) ---------------------------------

export interface ApplicationResponse {
  id: string;
  positionId: string;
  fullName: string;
  email: string;
  phone: string | null;
  location: string | null;
  totalYearsExperience: number;
  skills: string[];
  experience: ExperienceEntry[];
  education: EducationEntry[];
  coverLetter: string;
  links: string[];
  submittedAt: string;
}

/** Row in a position's candidate list: enough to scan, not the whole CV. */
export interface ApplicationSummary {
  id: string;
  positionId: string;
  fullName: string;
  email: string;
  totalYearsExperience: number;
  skills: string[];
  currentTitle: string | null;
  submittedAt: string;
}

export interface ApplicationListResponse {
  items: ApplicationSummary[];
  total: number;
  limit: number;
  offset: number;
}

export function toApplicationResponse(a: Application): ApplicationResponse {
  return {
    id: a.id,
    positionId: a.positionId,
    fullName: a.fullName,
    email: a.email,
    phone: a.phone,
    location: a.location,
    totalYearsExperience: a.totalYearsExperience,
    skills: a.skills,
    experience: a.experience,
    education: a.education,
    coverLetter: a.coverLetter,
    links: a.links,
    submittedAt: a.submittedAt.toISOString(),
  };
}

export function toApplicationSummary(a: Application): ApplicationSummary {
  const current = a.experience.find((e) => e.endDate === null) ?? null;
  return {
    id: a.id,
    positionId: a.positionId,
    fullName: a.fullName,
    email: a.email,
    totalYearsExperience: a.totalYearsExperience,
    skills: a.skills,
    currentTitle: current ? `${current.title} at ${current.company}` : null,
    submittedAt: a.submittedAt.toISOString(),
  };
}
