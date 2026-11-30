import * as Schema from "effect/Schema";

import { ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const ThreadContextCategory = Schema.Literals([
  "base-prompt",
  "t3-instructions",
  "preset-instructions",
  "tools",
  "mcp-tools",
  "mcp-instructions",
  "skills",
  "memory-files",
  "agents",
  "attachments",
  "conversation",
  "other",
]);
export type ThreadContextCategory = typeof ThreadContextCategory.Type;

/**
 * Reported: the provider counted it. Estimated: T3 measured text it sent, about four characters
 * per token. Remainder: the reported total less every other row.
 */
export const ThreadContextRowSource = Schema.Literals(["reported", "estimated", "remainder"]);
export type ThreadContextRowSource = typeof ThreadContextRowSource.Type;

export const ThreadContextRow = Schema.Struct({
  category: ThreadContextCategory,
  tokens: Schema.Number,
  source: ThreadContextRowSource,
});
export type ThreadContextRow = typeof ThreadContextRow.Type;

export const ThreadContextBreakdown = Schema.Struct({
  threadId: ThreadId,
  /** "provider" when the running session reported its own categories. */
  basis: Schema.Literals(["provider", "estimate"]),
  usedTokens: Schema.NullOr(Schema.Number),
  maxTokens: Schema.NullOr(Schema.Number),
  autoCompactThreshold: Schema.NullOr(Schema.Number),
  /** Tool definitions the provider loads only when the model searches for them. */
  deferredToolTokens: Schema.Number,
  rows: Schema.Array(ThreadContextRow),
  measuredAt: Schema.DateTimeUtc,
});
export type ThreadContextBreakdown = typeof ThreadContextBreakdown.Type;

export const ThreadContextBreakdownInput = Schema.Struct({ threadId: ThreadId });
export type ThreadContextBreakdownInput = typeof ThreadContextBreakdownInput.Type;

export class ThreadContextBreakdownError extends Schema.TaggedError<ThreadContextBreakdownError>()(
  "ThreadContextBreakdownError",
  {
    threadId: ThreadId,
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {}

/** Characters per token for estimates; no provider tokenizer is reachable on a subscription. */
const CONTEXT_ESTIMATE_CHARS_PER_TOKEN = 4;

export const estimateTextTokens = (text: string): number =>
  Math.ceil(text.length / CONTEXT_ESTIMATE_CHARS_PER_TOKEN);
