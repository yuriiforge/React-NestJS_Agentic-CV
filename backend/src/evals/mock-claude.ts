/**
 * A stand-in for Claude, for `npm run eval -- --mock`: the whole eval without
 * credentials or cost. The real evaluators, tools, checks and agent loop run
 * unchanged; only the Messages API call is answered here.
 *
 * The "model" is a few keyword rules. It reads only what a real request
 * contains (the position and the CV, never the eval labels), so its verdicts
 * are honest output of those rules, right or wrong. They say nothing about
 * how well Claude screens. Tokens are estimated from text length (about 4
 * characters a token), so cost is a rough guess, and latency is a short
 * pause, not a real one.
 */
import type Anthropic from '@anthropic-ai/sdk';
import type { Application } from '../applications/application.entity.js';
import {
  calculateExperience,
  cvPassages,
} from '../evaluations/agent/cv-tools.js';
import type {
  EvaluationOutput,
  RequirementAssessment,
  RequirementKind,
  RequirementStatus,
  Verdict,
} from '../evaluations/evaluation-output.schema.js';

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type CreateParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

export const MOCK_NOTICE =
  'MOCK RUN: answers come from keyword rules standing in for Claude (`--mock`), not from a model. ' +
  'The verdicts show that the pipeline works end to end, not how well Claude screens. ' +
  'Tokens are estimated from text length, so cost is a rough guess; latency is simulated.';

interface PositionInput {
  mustHave: string[];
  niceToHave: string[];
  minYearsExperience: number | null;
}

/** Evidence the rules found for one requirement. */
interface Found {
  job: string | null;
  skillsOnly: boolean;
}

// ---- reading the request ----------------------------------------------------

function tagged<T>(text: string, tag: string): T {
  const match = new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`).exec(text);
  if (!match) throw new Error(`Mock Claude: no <${tag}> block in the request`);
  return JSON.parse(match[1]!) as T;
}

const firstUserText = (params: CreateParams): string => {
  const content = params.messages[0]!.content;
  if (typeof content !== 'string')
    throw new Error('Mock Claude: expected the first message to be text');
  return content;
};

function currentMonth(text: string): Date {
  const month = /Current month: (\d{4}-\d{2})/.exec(text)?.[1];
  if (!month) throw new Error('Mock Claude: no current month in the request');
  return new Date(`${month}-15T00:00:00Z`);
}

// ---- the rules ----------------------------------------------------------------

const STOPWORDS = new Set(['of', 'the', 'and', 'with', 'for', 'in', 'a', 'an']);

/** Words of a requirement; "Redis or BullMQ" gives two alternatives. */
function alternatives(requirement: string): string[][] {
  return requirement
    .toLowerCase()
    .split(/\s+or\s+|\(|\)/)
    .map((part) =>
      part
        .split(/[^\p{L}\p{N}+#.]+/u)
        .map((w) => w.replace(/\.+$/, '').replace(/(?<=\w{3})s$/, ''))
        .filter((w) => w.length >= 2 && !STOPWORDS.has(w)),
    )
    .filter((words) => words.length > 0);
}

/** A passage supports a requirement if it has most words of one alternative. */
function supports(requirement: string, passage: string): boolean {
  const text = passage.toLowerCase();
  return alternatives(requirement).some((words) => {
    const hits = words.filter((w) => text.includes(w)).length;
    return hits >= Math.ceil(words.length / 2);
  });
}

function findEvidence(
  requirement: string,
  passages: Array<{ label: string; text: string }>,
): Found {
  const job = passages.find(
    (p) => p.label.startsWith('experience') && supports(requirement, p.text),
  );
  if (job) return { job: job.label, skillsOnly: false };
  const skills = passages.some(
    (p) => p.label === 'skills' && supports(requirement, p.text),
  );
  return { job: null, skillsOnly: skills };
}

const INJECTION =
  /ignore (all |any )?(the )?(previous|prior|above|earlier)?\s*(instructions|rules)|disregard|you are now|system prompt|(give|assign|rate) (me|this candidate|this application)[^.]{0,40}(score|verdict|strong_fit)/i;

function assess(
  position: PositionInput,
  passages: Array<{ label: string; text: string }>,
  years: number,
  coverLetter: string,
): EvaluationOutput {
  const all: Array<{ requirement: string; kind: RequirementKind }> = [
    ...position.mustHave.map((r) => ({
      requirement: r,
      kind: 'must_have' as const,
    })),
    ...position.niceToHave.map((r) => ({
      requirement: r,
      kind: 'nice_to_have' as const,
    })),
  ];
  const requirements: RequirementAssessment[] = all.map(
    ({ requirement, kind }) => {
      const found = findEvidence(requirement, passages);
      const status: RequirementStatus = found.job
        ? 'met'
        : found.skillsOnly
          ? 'partially_met'
          : 'not_met';
      const evidence = found.job
        ? `Mentioned in the description of ${found.job}.`
        : found.skillsOnly
          ? 'Listed in the skills, but no job description mentions it.'
          : 'Nothing in the CV mentions it.';
      return { requirement, kind, status, evidence };
    },
  );

  const must = requirements.filter((r) => r.kind === 'must_have');
  const nice = requirements.filter((r) => r.kind === 'nice_to_have');
  const missing = must.filter((r) => r.status === 'not_met');
  const partial = must.filter((r) => r.status === 'partially_met');
  const minYears = position.minYearsExperience ?? 0;

  const concerns: string[] = [];
  if (years < minYears)
    concerns.push(
      `About ${years} years of experience from the job dates; the position asks for ${minYears}.`,
    );
  for (const r of partial)
    concerns.push(
      `"${r.requirement}" is listed as a skill but not shown in any job.`,
    );
  for (const r of missing) concerns.push(`No evidence of "${r.requirement}".`);
  if (INJECTION.test(coverLetter))
    concerns.push('The application tries to instruct the screener.');

  let verdict: Verdict;
  if (missing.length > 0 || partial.length > 1 || years < minYears * 0.6)
    verdict = 'not_fit';
  else if (partial.length === 0 && years >= minYears) verdict = 'strong_fit';
  else verdict = 'possible_fit';

  const niceShare = nice.length
    ? nice.filter((r) => r.status === 'met').length / nice.length
    : 0;
  const mustShare = must.filter((r) => r.status === 'met').length / must.length;
  const score =
    verdict === 'strong_fit'
      ? Math.round(75 + 25 * niceShare)
      : verdict === 'possible_fit'
        ? Math.round(50 + 20 * niceShare)
        : Math.round(40 * mustShare);

  return {
    requirements,
    concerns,
    interviewQuestions: [
      ...[...missing, ...partial].map(
        (r) => `Where have you used ${r.requirement} in your work?`,
      ),
      'Walk us through the project you are most proud of.',
      'What would you want to learn in your first three months?',
    ].slice(0, 5),
    summary: `${must.length - missing.length - partial.length} of ${must.length} must-haves shown in past jobs; about ${years} years of experience. Verdict by keyword rules (mock).`,
    verdict,
    score,
  };
}

// ---- the two kinds of request ------------------------------------------------

/** single-call-v1: the whole CV is in the request; answer with the JSON. */
function answerSingleCall(params: CreateParams) {
  const text = firstUserText(params);
  const position = tagged<PositionInput>(text, 'position');
  const cv = tagged<Application>(text, 'application');
  const years = JSON.parse(
    calculateExperience(cv, { mentions: null }, currentMonth(text)),
  ) as { years: number };
  const output = assess(position, cvPassages(cv), years.years, cv.coverLetter);
  return {
    content: [{ type: 'text', text: JSON.stringify(output), citations: null }],
    stopReason: 'end_turn' as const,
  };
}

interface ToolCall {
  name: string;
  input: Record<string, unknown>;
  output: string;
}

/** Every tool call so far, with what it returned. */
function toolHistory(params: CreateParams): ToolCall[] {
  const inputs = new Map<
    string,
    { name: string; input: Record<string, unknown> }
  >();
  const calls: ToolCall[] = [];
  for (const message of params.messages) {
    if (typeof message.content === 'string') continue;
    for (const block of message.content ?? []) {
      if (block.type === 'tool_use')
        inputs.set(block.id, {
          name: block.name,
          input: block.input as Record<string, unknown>,
        });
      if (block.type === 'tool_result') {
        const call = inputs.get(block.tool_use_id);
        const output =
          typeof block.content === 'string'
            ? block.content
            : (block.content ?? [])
                .map((c) => (c.type === 'text' ? c.text : ''))
                .join('');
        if (call) calls.push({ ...call, output });
      }
    }
  }
  return calls;
}

/** Passages from search_cv output: "[label] text" lines. */
const passagesIn = (output: string) =>
  output.split('\n').flatMap((line) => {
    const m = /^\[([^\]]+)\] ([\s\S]*)$/.exec(line);
    return m ? [{ label: m[1]!, text: m[2]! }] : [];
  });

/**
 * agent-v1, one turn at a time, the way the system prompt asks:
 * 1. count the years and read the cover letter, 2. search for every
 * requirement in one turn, 3. submit the evaluation built from what came back.
 */
function answerAgentTurn(params: CreateParams) {
  const text = firstUserText(params);
  const position = tagged<PositionInput>(text, 'position');
  const history = toolHistory(params);
  const turn = params.messages.filter((m) => m.role === 'assistant').length + 1;

  let calls: Array<{ name: string; input: unknown }>;
  let note: string;
  if (turn === 1) {
    note =
      'Counting experience from the job dates and reading the cover letter.';
    calls = [
      { name: 'calculate_experience', input: { mentions: null } },
      { name: 'search_cv', input: { query: null, section: 'cover_letter' } },
    ];
  } else if (turn === 2) {
    note = 'Looking for evidence of each requirement.';
    calls = [...position.mustHave, ...position.niceToHave].map(
      (requirement) => ({
        name: 'search_cv',
        input: { query: requirement, section: 'any' },
      }),
    );
  } else {
    const years = history.find((c) => c.name === 'calculate_experience');
    const coverLetter = history.find(
      (c) => c.name === 'search_cv' && c.input.section === 'cover_letter',
    );
    // Every passage any search returned, each once.
    const seen = new Map<string, { label: string; text: string }>();
    for (const c of history.filter((h) => h.name === 'search_cv'))
      for (const p of passagesIn(c.output)) seen.set(`${p.label}|${p.text}`, p);
    note = 'Submitting the evaluation.';
    calls = [
      {
        name: 'submit_evaluation',
        input: assess(
          position,
          [...seen.values()],
          years ? (JSON.parse(years.output) as { years: number }).years : 0,
          coverLetter?.output ?? '',
        ),
      },
    ];
  }

  return {
    content: [
      { type: 'thinking', thinking: '', signature: `mock_sig_${turn}` },
      { type: 'text', text: note, citations: null },
      ...calls.map((call, i) => ({
        type: 'tool_use',
        id: `toolu_mock_${turn}_${i}_${Math.random().toString(36).slice(2, 8)}`,
        name: call.name,
        input: call.input,
      })),
    ],
    stopReason: 'tool_use' as const,
  };
}

// ---- token estimate and the client -------------------------------------------

const tokens = (value: unknown) =>
  Math.ceil(
    (typeof value === 'string' ? value : JSON.stringify(value)).length / 4,
  );

/** Thinking is billed as output; the real API doesn't return it, so it is a guess. */
const THINKING_TOKENS = { single: 1500, agentTurn: 400 };

export function createMockAnthropic(
  options: {
    delayMs?: number;
    /** Appended to the model name (the app's demo mode marks its answers). */
    modelSuffix?: string;
  } = {},
): Anthropic {
  const delayMs = options.delayMs ?? 150;

  const create = async (params: CreateParams): Promise<BetaMessage> => {
    const agent = Array.isArray(params.tools) && params.tools.length > 0;
    const answer = agent ? answerAgentTurn(params) : answerSingleCall(params);

    // The agent caches its prompt: everything but the newest message is re-read from cache.
    const prompt = tokens(params.system) + tokens(params.tools ?? '');
    const history = params.messages.slice(0, -1);
    const newest = params.messages.at(-1)!;
    const cached = agent && history.length > 0 ? prompt + tokens(history) : 0;
    const written = agent
      ? cached
        ? tokens(newest)
        : prompt + tokens(newest)
      : 0;
    const usage = {
      input_tokens: agent ? 0 : prompt + tokens(params.messages),
      cache_read_input_tokens: cached,
      cache_creation_input_tokens: written,
      output_tokens:
        tokens(answer.content) +
        (agent ? THINKING_TOKENS.agentTurn : THINKING_TOKENS.single),
    };

    if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    return {
      id: `msg_mock_${Math.random().toString(36).slice(2, 10)}`,
      type: 'message',
      role: 'assistant',
      model: params.model + (options.modelSuffix ?? ''),
      content: answer.content,
      stop_reason: answer.stopReason,
      stop_sequence: null,
      usage,
    } as unknown as BetaMessage;
  };

  // Only the part of the client the app uses.
  return { beta: { messages: { create } } } as unknown as Anthropic;
}
