import type Anthropic from '@anthropic-ai/sdk';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { Application } from '../../applications/application.entity.js';
import type { AppConfigService } from '../../config/env.schema.js';
import { strictJsonSchema } from '../../llm/json-schema.js';
import { addCost, addUsage, NO_USAGE } from '../../llm/llm.pricing.js';
import { LlmService, textOf } from '../../llm/llm.service.js';
import type { Position } from '../../positions/position.entity.js';
import {
  evaluationOutputSchema,
  type EvaluationOutput,
} from '../evaluation-output.schema.js';
import {
  checkEvaluation,
  EvaluationFailedError,
  unusableStop,
  type AgentStep,
  type EvaluationDraft,
  type Evaluator,
} from '../evaluator.js';
import { redactContactDetails } from '../evaluator.prompt.js';
import {
  AGENT_SYSTEM_PROMPT,
  buildAgentInput,
  LAST_TURN,
  NUDGE_SUBMIT,
} from './agent.prompt.js';
import { calculateExperience, CV_SECTIONS, searchCv } from './cv-tools.js';

type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type ToolUseBlock = Anthropic.Beta.Messages.BetaToolUseBlock;
type ToolResult = Anthropic.Beta.Messages.BetaToolResultBlockParam;
type UserBlock = ToolResult | Anthropic.Beta.Messages.BetaTextBlockParam;

const searchCvInput = z.object({
  query: z
    .string()
    .nullable()
    .describe(
      'Words to look for, such as "PostgreSQL migrations". null lists the whole section.',
    ),
  section: z
    .enum(CV_SECTIONS)
    .describe('Where to look; "any" searches the whole CV'),
});

const calculateExperienceInput = z.object({
  mentions: z
    .string()
    .nullable()
    .describe(
      'Count only jobs whose title or description mention this, such as "NestJS"; null counts every job',
    ),
});

/** strict: the API checks every call against the schema before it reaches us. */
const tool = (name: string, description: string, schema: z.ZodType) => ({
  name,
  description,
  input_schema: strictJsonSchema(
    schema,
  ) as Anthropic.Beta.Messages.BetaTool.InputSchema,
  strict: true,
});

export const AGENT_TOOLS = [
  tool(
    'search_cv',
    "Search the candidate's CV: job descriptions, skills, education, cover letter and links. Returns matching passages labeled with where they come from (for a job: title, company and dates).",
    searchCvInput,
  ),
  tool(
    'calculate_experience',
    'Months and years of work experience from the job dates, as of the current month, with overlapping jobs counted once. Optionally only the jobs that mention something.',
    calculateExperienceInput,
  ),
  tool(
    'submit_evaluation',
    'Submit the finished evaluation. This ends the session if it is accepted; if it is rejected, the error says what to fix.',
    evaluationOutputSchema,
  ),
];

/** Per turn: room for adaptive thinking plus tool calls or the final evaluation. */
const MAX_TOKENS = 16_000;

interface ToolOutcome {
  output: string;
  isError: boolean;
  /** Set when submit_evaluation was accepted. */
  evaluation?: EvaluationOutput;
}

/**
 * Evaluator v2: an agent loop written by hand. The model sees an outline of
 * the CV and gathers evidence with tools, then submits its evaluation through
 * a tool whose input is checked like v1's answer. It stops on submission, at
 * AGENT_MAX_STEPS turns or once AGENT_MAX_COST_USD is spent; every turn is
 * kept as a trace.
 */
@Injectable()
export class AgentEvaluator implements Evaluator {
  readonly version = 'agent-v1';

  constructor(
    private readonly llm: LlmService,
    @Inject(ConfigService) private readonly config: AppConfigService,
  ) {}

  async evaluate(
    position: Position,
    submitted: Application,
    now = new Date(),
  ): Promise<EvaluationDraft> {
    // The prompt and every tool work on this copy, never on the contact details.
    const application = redactContactDetails(submitted);
    const maxSteps = this.config.get('AGENT_MAX_STEPS', { infer: true });
    const maxCostUsd = this.config.get('AGENT_MAX_COST_USD', { infer: true });

    // Append-only: earlier turns (thinking blocks included) go back unchanged.
    const messages: MessageParam[] = [
      { role: 'user', content: buildAgentInput(position, application, now) },
    ];
    const trace: AgentStep[] = [];
    let usage = NO_USAGE;
    let costUsd: number | null = 0;
    let durationMs = 0;

    for (let step = 1; step <= maxSteps; step++) {
      const result = await this.llm.createMessage({
        max_tokens: MAX_TOKENS,
        system: AGENT_SYSTEM_PROMPT,
        tools: AGENT_TOOLS,
        messages,
        // Each turn resends the conversation so far: cache it.
        cache_control: { type: 'ephemeral' },
      });
      const { message } = result;
      usage = addUsage(usage, result.usage);
      costUsd = addCost(costUsd, result.costUsd);
      durationMs += result.durationMs;

      const record: AgentStep = {
        step,
        model: result.model,
        stopReason: message.stop_reason,
        text: textOf(message),
        toolCalls: [],
        usage: result.usage,
        costUsd: result.costUsd,
        durationMs: result.durationMs,
      };
      trace.push(record);

      const stop = unusableStop(message);
      if (stop)
        throw new EvaluationFailedError(stop.reason, stop.message, trace);

      messages.push({
        role: 'assistant',
        // Response blocks go back as request blocks unchanged (same shapes).
        content:
          message.content as Anthropic.Beta.Messages.BetaContentBlockParam[],
      });

      const toolUses = message.content.filter(
        (b): b is ToolUseBlock => b.type === 'tool_use',
      );
      const reply: UserBlock[] = [];
      let submitted: EvaluationOutput | undefined;
      for (const call of toolUses) {
        const outcome = this.runTool(call, position, application, now);
        record.toolCalls.push({
          name: call.name,
          input: call.input,
          output: outcome.output,
          isError: outcome.isError,
        });
        reply.push({
          type: 'tool_result',
          tool_use_id: call.id,
          content: outcome.output,
          ...(outcome.isError ? { is_error: true } : {}),
        });
        submitted ??= outcome.evaluation;
      }

      if (submitted) {
        return {
          ...submitted,
          evaluator: this.version,
          model: result.model,
          usage,
          costUsd,
          durationMs,
          trace,
        };
      }

      if (costUsd !== null && costUsd > maxCostUsd) {
        throw new EvaluationFailedError(
          'budget_exceeded',
          `The agent spent $${costUsd} without submitting an evaluation (budget $${maxCostUsd})`,
          trace,
        );
      }

      if (toolUses.length === 0)
        reply.push({ type: 'text', text: NUDGE_SUBMIT });
      if (step === maxSteps - 1) reply.push({ type: 'text', text: LAST_TURN });
      messages.push({ role: 'user', content: reply });
    }

    throw new EvaluationFailedError(
      'step_limit',
      `The agent did not submit an evaluation within ${maxSteps} turns`,
      trace,
    );
  }

  private runTool(
    call: ToolUseBlock,
    position: Position,
    application: Application,
    now: Date,
  ): ToolOutcome {
    try {
      switch (call.name) {
        case 'search_cv':
          return {
            output: searchCv(application, searchCvInput.parse(call.input)),
            isError: false,
          };
        case 'calculate_experience':
          return {
            output: calculateExperience(
              application,
              calculateExperienceInput.parse(call.input),
              now,
            ),
            isError: false,
          };
        case 'submit_evaluation': {
          const evaluation = checkEvaluation(position, call.input);
          return { output: 'Evaluation accepted.', isError: false, evaluation };
        }
        default:
          return { output: `Unknown tool "${call.name}"`, isError: true };
      }
    } catch (error) {
      // Bad input goes back to the model to fix, rather than failing the evaluation.
      const reason =
        error instanceof EvaluationFailedError
          ? error.message
          : error instanceof z.ZodError
            ? `Invalid input: ${error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`
            : String(error);
      return { output: `Rejected: ${reason}`, isError: true };
    }
  }
}
