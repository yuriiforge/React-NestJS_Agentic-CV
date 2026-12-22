import { z } from 'zod';
import { POSITION_STATUSES, type Position } from './position.entity.js';

const requirement = z.string().trim().min(1).max(300);

/** Rejects lists that repeat a requirement (case-insensitive). */
function noDuplicates(list: string[]): boolean {
  return new Set(list.map((item) => item.toLowerCase())).size === list.length;
}

export const createPositionSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(10_000),
    mustHave: z
      .array(requirement)
      .min(1)
      .max(20)
      .refine(noDuplicates, 'Requirements must be unique'),
    niceToHave: z
      .array(requirement)
      .max(20)
      .refine(noDuplicates, 'Requirements must be unique')
      .default([]),
    minYearsExperience: z.number().int().min(0).max(50).default(0),
    location: z.string().trim().min(1).max(200).default('Remote'),
  })
  .refine(
    (p) => noDuplicates([...p.mustHave, ...p.niceToHave]),
    { message: 'A requirement cannot be both must-have and nice-to-have', path: ['niceToHave'] },
  );
export type CreatePositionInput = z.infer<typeof createPositionSchema>;

export const listPositionsQuerySchema = z.object({
  status: z.enum(POSITION_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListPositionsQuery = z.infer<typeof listPositionsQuerySchema>;

export const positionIdSchema = z.uuid();

/** What the API returns for a position (never the entity itself). */
export interface PositionResponse {
  id: string;
  title: string;
  description: string;
  mustHave: string[];
  niceToHave: string[];
  minYearsExperience: number;
  location: string;
  status: Position['status'];
  createdAt: string;
  updatedAt: string;
}

export interface PositionListResponse {
  items: PositionResponse[];
  total: number;
  limit: number;
  offset: number;
}

export function toPositionResponse(position: Position): PositionResponse {
  return {
    id: position.id,
    title: position.title,
    description: position.description,
    mustHave: position.mustHave,
    niceToHave: position.niceToHave,
    minYearsExperience: position.minYearsExperience,
    location: position.location,
    status: position.status,
    createdAt: position.createdAt.toISOString(),
    updatedAt: position.updatedAt.toISOString(),
  };
}
