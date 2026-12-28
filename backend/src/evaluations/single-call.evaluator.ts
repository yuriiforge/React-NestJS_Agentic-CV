import { Injectable } from '@nestjs/common';
import type { Application } from '../applications/application.entity.js';
import { LlmService, textOf } from '../llm/llm.service.js';
import type { Position } from '../positions/position.entity.js';
import { evaluationOutputFormat } from './evaluation-output.schema.js';
import {
  buildEvaluationInput,
  EVALUATOR_SYSTEM_PROMPT,
  redactContactDetails,
} from './evaluator.prompt.js';
import {
  checkEvaluation,
  EvaluationFailedError,
  unusableStop,
  type EvaluationDraft,
  type Evaluator,
} from './evaluator.js';

/** Room for adaptive thinking plus the JSON answer. */
const MAX_TOKENS = 16_000;

/**
 * Evaluator v1, the baseline: one structured-output call with the whole CV.
 * No tools and no loop; later evaluators are measured against this one.
 */
@Injectable()
export class SingleCallEvaluator implements Evaluator {
  readonly version = 'single-call-v1';

  constructor(private readonly llm: LlmService) {}

  async evaluate(
    position: Position,
    application: Application,
    now = new Date(),
  ): Promise<EvaluationDraft> {
    const cv = redactContactDetails(application);
    const result = await this.llm.createMessage({
      max_tokens: MAX_TOKENS,
      system: EVALUATOR_SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: buildEvaluationInput(position, cv, now),
        },
      ],
      output_config: { format: evaluationOutputFormat },
    });

    const stop = unusableStop(result.message);
    if (stop) throw stop;

    let json: unknown;
    try {
      json = JSON.parse(textOf(result.message));
    } catch {
      throw new EvaluationFailedError(
        'invalid_output',
        'The evaluation was not valid JSON',
      );
    }

    return {
      ...checkEvaluation(position, json),
      evaluator: this.version,
      model: result.model,
      usage: result.usage,
      costUsd: result.costUsd,
      durationMs: result.durationMs,
      trace: null,
    };
  }
}
