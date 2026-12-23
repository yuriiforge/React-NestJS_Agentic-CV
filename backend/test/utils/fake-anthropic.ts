/**
 * A scripted stand-in for the Anthropic client, so tests never call the real API.
 *
 *   const fake = createFakeAnthropic([fakeMessage({ text: 'pong' })]);
 *   // provide ANTHROPIC_CLIENT_FACTORY: () => fake.client
 *   ...
 *   expect(fake.requests[0].model).toBe('claude-opus-5-5');
 *
 * Each call to beta.messages.create returns the next scripted response (or
 * throws it, if it is an Error). Running out of responses fails the test.
 */
import type Anthropic from '@anthropic-ai/sdk';

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type BetaContentBlock = Anthropic.Beta.Messages.BetaContentBlock;
type CreateParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

export interface FakeAnthropic {
  client: Anthropic;
  /** Every request the code under test sent, in order. */
  requests: CreateParams[];
  /** Scripts more responses (for a fake shared by several tests, e.g. in e2e). */
  enqueue(...responses: Array<BetaMessage | Error>): void;
  /**
   * Answers requests by their content once the queue is empty, for calls
   * whose order isn't fixed (concurrent evaluations).
   */
  respondWith(handler: FakeHandler | null): void;
  /** Drops the remaining responses, the handler and the recorded requests. */
  reset(): void;
}

export type FakeHandler = (
  params: CreateParams,
) => BetaMessage | Error | Promise<BetaMessage | Error>;

export function createFakeAnthropic(
  responses: Array<BetaMessage | Error> = [],
): FakeAnthropic {
  const queue = [...responses];
  const requests: CreateParams[] = [];
  let handler: FakeHandler | null = null;

  const create = async (params: CreateParams): Promise<BetaMessage> => {
    requests.push(structuredClone(params));
    const next = queue.shift() ?? (handler ? await handler(params) : undefined);
    if (!next)
      throw new Error(
        `Fake Anthropic: no scripted response left for request #${requests.length}`,
      );
    if (next instanceof Error) throw next;
    return next;
  };

  // Only the part of the client the app uses; cast because the real type is much larger.
  const client = { beta: { messages: { create } } } as unknown as Anthropic;
  return {
    client,
    requests,
    enqueue: (...more) => queue.push(...more),
    respondWith: (next) => {
      handler = next;
    },
    reset: () => {
      queue.length = 0;
      requests.length = 0;
      handler = null;
    },
  };
}

export interface FakeMessageOptions {
  text?: string;
  content?: BetaContentBlock[];
  model?: string;
  stopReason?: BetaMessage['stop_reason'];
  inputTokens?: number;
  outputTokens?: number;
}

/** A minimal but well-formed API response. */
export function fakeMessage(options: FakeMessageOptions = {}): BetaMessage {
  const content =
    options.content ??
    ([
      { type: 'text', text: options.text ?? 'ok', citations: null },
    ] as BetaContentBlock[]);
  return {
    id: `msg_fake_${Math.random().toString(36).slice(2, 10)}`,
    type: 'message',
    role: 'assistant',
    model: options.model ?? 'claude-opus-5-5',
    content,
    stop_reason: options.stopReason ?? 'end_turn',
    stop_sequence: null,
    usage: {
      input_tokens: options.inputTokens ?? 100,
      output_tokens: options.outputTokens ?? 50,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    },
  } as unknown as BetaMessage;
}

let toolUseCounter = 0;

/**
 * A turn in which the model calls tools (stop_reason "tool_use"), opening with
 * a thinking block like the real API does, so tests can check it is sent back.
 */
export function fakeToolUse(
  calls: Array<{ name: string; input: unknown }>,
  options: Omit<FakeMessageOptions, 'content' | 'stopReason'> = {},
): BetaMessage {
  const content = [
    { type: 'thinking', thinking: '', signature: `sig_${++toolUseCounter}` },
    ...calls.map((call) => ({
      type: 'tool_use',
      id: `toolu_fake_${++toolUseCounter}`,
      name: call.name,
      input: call.input,
    })),
  ] as BetaContentBlock[];
  return fakeMessage({ ...options, content, stopReason: 'tool_use' });
}
