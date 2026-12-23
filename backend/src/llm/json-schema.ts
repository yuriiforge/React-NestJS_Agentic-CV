import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';

/**
 * A Zod schema as the JSON Schema subset that structured outputs and strict
 * tools accept. The SDK helper does the conversion: limits such as min/max
 * become descriptions, so validate the answer with the Zod schema as well.
 */
export function strictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  return betaZodOutputFormat(schema).schema;
}
