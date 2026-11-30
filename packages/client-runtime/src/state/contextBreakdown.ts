import {
  WS_METHODS,
  type OrchestrationV2ProviderTurn,
  type ProviderThreadId,
  type ProviderTurnId,
} from "@t3tools/contracts";
import type { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcQueryAtomFamily } from "./runtime.ts";

/** What fills a thread's context window, read only while something shows it. */
export function createContextBreakdownEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    breakdown: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:thread-context-breakdown",
      tag: WS_METHODS.threadContextBreakdown,
      // Each read can ask a live provider session for a count.
      staleTimeMs: 5_000,
    }),
  };
}

export interface ContextTurn {
  readonly providerTurnId: ProviderTurnId;
  readonly ordinal: number;
  /** How full the context was when the turn last reported. */
  readonly usedTokens: number | null;
  /** Includes cache reads and writes. */
  readonly inputTokens: number | null;
  readonly cachedInputTokens: number | null;
  /** Includes reasoning. */
  readonly outputTokens: number | null;
  readonly reasoningTokens: number | null;
  readonly compacted: boolean;
}

/** The active conversation's most recent turns that reported usage, oldest first. */
export function deriveContextTurns(input: {
  readonly providerTurns: ReadonlyArray<OrchestrationV2ProviderTurn>;
  readonly providerThreadId: ProviderThreadId | null;
  readonly compactedTurnIds: ReadonlySet<ProviderTurnId>;
  readonly limit: number;
}): ReadonlyArray<ContextTurn> {
  const turns: Array<ContextTurn> = [];
  for (const turn of input.providerTurns) {
    if (input.providerThreadId !== null && turn.providerThreadId !== input.providerThreadId) {
      continue;
    }
    const usage = turn.turnTokenUsage;
    if (turn.tokenUsage === undefined && usage === undefined) continue;
    turns.push({
      providerTurnId: turn.id,
      ordinal: turn.ordinal,
      usedTokens: turn.tokenUsage?.usedTokens ?? null,
      inputTokens: usage?.inputTokens ?? null,
      cachedInputTokens: usage?.cachedInputTokens ?? null,
      outputTokens: usage?.outputTokens ?? null,
      reasoningTokens: usage?.reasoningTokens ?? null,
      compacted: input.compactedTurnIds.has(turn.id),
    });
  }
  turns.sort((left, right) => left.ordinal - right.ordinal);
  return turns.slice(-input.limit);
}

/** Share of input tokens read from the prompt cache, over turns that report both. */
export function contextCacheHitRate(turns: ReadonlyArray<ContextTurn>): number | null {
  let input = 0;
  let cached = 0;
  for (const turn of turns) {
    if (turn.inputTokens === null || turn.cachedInputTokens === null) continue;
    input += turn.inputTokens;
    cached += turn.cachedInputTokens;
  }
  return input > 0 ? cached / input : null;
}
