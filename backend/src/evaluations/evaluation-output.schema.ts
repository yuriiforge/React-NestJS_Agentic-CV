import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

export const VERDICTS = ['strong_fit', 'possible_fit', 'not_fit'] as const;
export type Verdict = (typeof VERDICTS)[number];

export const REQUIREMENT_KINDS = ['must_have', 'nice_to_have'] as const;
export type RequirementKind = (typeof REQUIREMENT_KINDS)[number];

export const REQUIREMENT_STATUSES = [
  'met',
  'partially_met',
  'not_met',
  'unclear',
] as const;
export type RequirementStatus = (typeof REQUIREMENT_STATUSES)[number];

const requirementAssessmentSchema = z.object({
  requirement: z
    .string()
    .describe('The requirement text, copied exactly from the position'),
  kind: z.enum(REQUIREMENT_KINDS),
  status: z.enum(REQUIREMENT_STATUSES),
  evidence: z
    .string()
    .describe(
      'What in the CV supports the status, with the job it comes from; for not_met, what is missing',
    ),
});
export type RequirementAssessment = z.infer<typeof requirementAssessmentSchema>;

/**
 * What the model must return. Field order is the order it writes them in:
 * the evidence first, the verdict last.
 */
export const evaluationOutputSchema = z.object({
  requirements: z.array(requirementAssessmentSchema),
  concerns: z.array(z.string()),
  interviewQuestions: z.array(z.string()),
  summary: z.string(),
  verdict: z.enum(VERDICTS),
  score: z.int().min(0).max(100),
});
export type EvaluationOutput = z.infer<typeof evaluationOutputSchema>;

/**
 * The structured-output format sent in output_config.format. The SDK helper
 * converts the Zod schema into the JSON Schema subset the API accepts (limits
 * such as min/max become descriptions, so our own parse still enforces them).
 * Only the plain JSON part is kept: the helper's parse function is not request data.
 */
const { type, schema } = betaZodOutputFormat(evaluationOutputSchema);
export const evaluationOutputFormat = { type, schema };
