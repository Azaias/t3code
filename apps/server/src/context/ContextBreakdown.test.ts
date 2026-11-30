import { assert, describe, it } from "@effect/vitest";
import {
  type OrchestrationV2ProviderThread,
  type OrchestrationV2ProviderTurn,
  type OrchestrationV2TurnItem,
  ProviderThreadId,
  ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import {
  attachmentTokensSinceCompaction,
  composeContextBreakdown,
  IMAGE_TOKENS_ESTIMATE,
  latestReportedUsage,
} from "./ContextBreakdown.ts";

const THREAD_ID = ThreadId.make("thread-1");
const ACTIVE = ProviderThreadId.make("provider-thread-active");
const OLD = ProviderThreadId.make("provider-thread-old");
const MEASURED_AT = DateTime.makeUnsafe("2026-11-30T12:00:00Z");
const at = (minute: number) => DateTime.makeUnsafe(Date.UTC(2026, 10, 30, 10, minute));

// Only the fields these helpers read; the rest of a turn item doesn't matter here.
const userMessage = (
  minute: number,
  fields: {
    readonly images?: number;
    readonly files?: number;
    readonly records?: ReadonlyArray<unknown>;
    readonly providerThreadId?: ProviderThreadId | null;
  } = {},
) =>
  ({
    type: "user_message",
    providerThreadId: fields.providerThreadId === undefined ? ACTIVE : fields.providerThreadId,
    status: "completed",
    startedAt: at(minute),
    completedAt: null,
    updatedAt: at(minute),
    attachments: [
      ...Array.from({ length: fields.images ?? 0 }, (_, index) => ({
        type: "image",
        id: `image-${minute}-${index}`,
        name: "shot.png",
        mimeType: "image/png",
        sizeBytes: 1_000,
      })),
      ...Array.from({ length: fields.files ?? 0 }, (_, index) => ({
        type: "file",
        id: `file-${minute}-${index}`,
        name: "big.log",
        mimeType: "text/plain",
        sizeBytes: 5_000_000,
      })),
    ],
    ...(fields.records === undefined ? {} : { context: { version: 1, records: fields.records } }),
  }) as unknown as OrchestrationV2TurnItem;

const compaction = (minute: number, afterTokenCount?: number) =>
  ({
    type: "compaction",
    providerThreadId: ACTIVE,
    status: "completed",
    startedAt: at(minute),
    completedAt: at(minute),
    updatedAt: at(minute),
    ...(afterTokenCount === undefined ? {} : { afterTokenCount }),
  }) as unknown as OrchestrationV2TurnItem;

const providerThread = { id: ACTIVE } as OrchestrationV2ProviderThread;

const turn = (minute: number, usedTokens: number, providerThreadId = ACTIVE) =>
  ({
    providerThreadId,
    tokenUsage: {
      usedTokens,
      maxTokens: 200_000,
      autoCompactThreshold: 167_000,
      updatedAt: DateTime.formatIso(at(minute)),
    },
  }) as OrchestrationV2ProviderTurn;

describe("attachmentTokensSinceCompaction", () => {
  it("counts images and context chips, not files sent as paths", () => {
    const records = [{ kind: "terminal", text: "x".repeat(400) }];
    const tokens = attachmentTokensSinceCompaction(
      [userMessage(1, { images: 2, files: 3, records })],
      providerThread,
    );
    assert.strictEqual(
      tokens,
      2 * IMAGE_TOKENS_ESTIMATE + Math.ceil(JSON.stringify(records).length / 4),
    );
  });

  it("drops what a compaction summarized away", () => {
    const tokens = attachmentTokensSinceCompaction(
      [userMessage(1, { images: 3 }), compaction(2), userMessage(3, { images: 1 })],
      providerThread,
    );
    assert.strictEqual(tokens, IMAGE_TOKENS_ESTIMATE);
  });

  it("skips messages another provider's conversation received", () => {
    const tokens = attachmentTokensSinceCompaction(
      [userMessage(1, { images: 2, providerThreadId: OLD }), userMessage(2, { images: 1 })],
      providerThread,
    );
    assert.strictEqual(tokens, IMAGE_TOKENS_ESTIMATE);
  });
});

describe("latestReportedUsage", () => {
  it("takes the active conversation's newest report", () => {
    const usage = latestReportedUsage({
      providerThread,
      providerTurns: [turn(1, 10_000), turn(3, 30_000), turn(5, 99_000, OLD)],
      items: [],
    });
    assert.deepEqual(usage, {
      usedTokens: 30_000,
      maxTokens: 200_000,
      autoCompactThreshold: 167_000,
    });
  });

  it("uses what a later compaction left", () => {
    const usage = latestReportedUsage({
      providerThread,
      providerTurns: [turn(1, 150_000)],
      items: [compaction(2, 12_000)],
    });
    assert.strictEqual(usage.usedTokens, 12_000);
  });
});

describe("composeContextBreakdown", () => {
  const fallback = {
    usedTokens: 50_000,
    maxTokens: 200_000,
    autoCompactThreshold: 167_000,
    t3Tokens: 3_000,
    presetTokens: 1_000,
  };

  it("estimates and leaves the conversation as the remainder when no provider reports", () => {
    const breakdown = composeContextBreakdown({
      threadId: THREAD_ID,
      measuredAt: MEASURED_AT,
      report: undefined,
      attachmentTokens: 1_600,
      fallback,
    });
    assert.strictEqual(breakdown.basis, "estimate");
    assert.deepEqual(breakdown.rows, [
      { category: "t3-instructions", tokens: 3_000, source: "estimated" },
      { category: "preset-instructions", tokens: 1_000, source: "estimated" },
      { category: "attachments", tokens: 1_600, source: "estimated" },
      { category: "conversation", tokens: 44_400, source: "remainder" },
    ]);
  });

  it("carves attachments out of a reported conversation, keeping the total", () => {
    const breakdown = composeContextBreakdown({
      threadId: THREAD_ID,
      measuredAt: MEASURED_AT,
      report: {
        usedTokens: 12_000,
        maxTokens: 200_000,
        autoCompactThreshold: 167_000,
        deferredToolTokens: 400,
        rows: [
          { category: "tools", tokens: 7_000, source: "reported" },
          { category: "conversation", tokens: 5_000, source: "reported" },
        ],
      },
      attachmentTokens: 1_600,
      fallback,
    });
    assert.strictEqual(breakdown.basis, "provider");
    assert.deepEqual(breakdown.rows, [
      { category: "tools", tokens: 7_000, source: "reported" },
      { category: "attachments", tokens: 1_600, source: "estimated" },
      { category: "conversation", tokens: 3_400, source: "remainder" },
    ]);
    assert.strictEqual(breakdown.deferredToolTokens, 400);
  });

  it("shows only estimates before the thread has reported any usage", () => {
    const breakdown = composeContextBreakdown({
      threadId: THREAD_ID,
      measuredAt: MEASURED_AT,
      report: undefined,
      attachmentTokens: 0,
      fallback: { ...fallback, usedTokens: null },
    });
    assert.deepEqual(
      breakdown.rows.map((row) => row.category),
      ["t3-instructions", "preset-instructions"],
    );
  });
});
