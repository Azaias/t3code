import { assert, describe, it } from "@effect/vitest";
import {
  type OrchestrationV2ProviderTurn,
  ProviderThreadId,
  ProviderTurnId,
} from "@t3tools/contracts";

import { contextCacheHitRate, deriveContextTurns } from "./contextBreakdown.ts";

const ACTIVE = ProviderThreadId.make("active");
const OLD = ProviderThreadId.make("old");

// Only the fields the derivation reads.
const turn = (
  ordinal: number,
  fields: { readonly input?: number; readonly cached?: number; readonly thread?: ProviderThreadId },
) =>
  ({
    id: ProviderTurnId.make(`turn-${ordinal}`),
    providerThreadId: fields.thread ?? ACTIVE,
    ordinal,
    tokenUsage: { usedTokens: ordinal * 1_000, updatedAt: "2026-11-30T00:00:00Z" },
    ...(fields.input === undefined
      ? {}
      : {
          turnTokenUsage: {
            usageScope: "main_agent",
            usageStatus: "complete",
            hasSubagents: false,
            inputTokens: fields.input,
            outputTokens: 10,
            ...(fields.cached === undefined ? {} : { cachedInputTokens: fields.cached }),
          },
        }),
  }) as OrchestrationV2ProviderTurn;

describe("deriveContextTurns", () => {
  it("keeps the active conversation's latest turns in order and marks compactions", () => {
    const turns = deriveContextTurns({
      providerTurns: [turn(3, {}), turn(1, {}), turn(2, { thread: OLD }), turn(4, {})],
      providerThreadId: ACTIVE,
      compactedTurnIds: new Set([ProviderTurnId.make("turn-3")]),
      limit: 2,
    });
    assert.deepEqual(
      turns.map((entry) => [entry.ordinal, entry.usedTokens, entry.compacted]),
      [
        [3, 3_000, true],
        [4, 4_000, false],
      ],
    );
  });
});

describe("contextCacheHitRate", () => {
  it("weights by input and skips turns without a cache count", () => {
    const turns = deriveContextTurns({
      providerTurns: [
        turn(1, { input: 1_000, cached: 900 }),
        turn(2, { input: 3_000, cached: 1_500 }),
        turn(3, { input: 5_000 }),
      ],
      providerThreadId: ACTIVE,
      compactedTurnIds: new Set(),
      limit: 10,
    });
    assert.strictEqual(contextCacheHitRate(turns), 2_400 / 4_000);
  });

  it("is unknown when no turn reports its cache", () => {
    assert.strictEqual(contextCacheHitRate([]), null);
  });
});
