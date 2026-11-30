import type { SDKControlGetContextUsageResponse } from "@anthropic-ai/claude-agent-sdk";
import { assert, describe, it } from "@effect/vitest";

import {
  claudeContextUsage,
  claudeSystemPromptTokens,
  recordClaudeSystemPromptText,
} from "./claudeContextUsage.ts";

type Category = SDKControlGetContextUsageResponse["categories"][number];

const category = (
  id: Category["id"],
  tokens: number,
  kind: Category["kind"] = "used",
): Category => ({
  ...(id === undefined ? {} : { id }),
  name: String(id),
  tokens,
  color: "",
  kind,
});

// The categories a Claude Haiku session reported after one turn.
const report = (categories: ReadonlyArray<Category>): SDKControlGetContextUsageResponse =>
  ({
    categories: [...categories],
    totalTokens: 37_455,
    maxTokens: 200_000,
    rawMaxTokens: 200_000,
    percentage: 19,
    gridRows: [],
    model: "claude-haiku-4-5",
    memoryFiles: [],
    mcpTools: [],
    agents: [],
    isAutoCompactEnabled: true,
    autoCompactThreshold: 167_000,
    apiUsage: null,
  }) as unknown as SDKControlGetContextUsageResponse;

const HAIKU_TURN = [
  category("system_prompt", 8_582),
  category("system_tools", 23_221),
  category("mcp_instructions", 473),
  category("mcp_tools_deferred", 1_464, "deferred"),
  category("system_tools_deferred", 19_418, "deferred"),
  category("skills", 2_125),
  category("messages", 3_054),
  category("free_space", 162_545, "free"),
];

describe("claudeContextUsage", () => {
  it("splits T3's block and the preset out of the system prompt, and rows sum to the total", () => {
    const usage = claudeContextUsage(report(HAIKU_TURN), { t3: 2_000, preset: 500 });
    assert.deepEqual(usage.rows, [
      { category: "t3-instructions", source: "estimated", tokens: 2_000 },
      { category: "preset-instructions", source: "estimated", tokens: 500 },
      { category: "base-prompt", source: "remainder", tokens: 6_082 },
      { category: "tools", source: "reported", tokens: 23_221 },
      { category: "mcp-instructions", source: "reported", tokens: 473 },
      { category: "skills", source: "reported", tokens: 2_125 },
      { category: "conversation", source: "reported", tokens: 3_054 },
    ]);
    assert.strictEqual(
      usage.rows.reduce((sum, row) => sum + row.tokens, 0),
      usage.usedTokens,
    );
    assert.strictEqual(usage.deferredToolTokens, 20_882);
    assert.strictEqual(usage.autoCompactThreshold, 167_000);
  });

  it("keeps the system prompt reported when T3 sent nothing into it", () => {
    const usage = claudeContextUsage(report([category("system_prompt", 8_000)]), {
      t3: 0,
      preset: 0,
    });
    assert.deepEqual(usage.rows, [{ category: "base-prompt", source: "reported", tokens: 8_000 }]);
  });

  it("never estimates past what Claude counted", () => {
    const usage = claudeContextUsage(report([category("system_prompt", 1_000)]), {
      t3: 900,
      preset: 500,
    });
    assert.deepEqual(usage.rows, [
      { category: "t3-instructions", source: "estimated", tokens: 900 },
      { category: "preset-instructions", source: "estimated", tokens: 100 },
    ]);
  });

  it("folds rows it doesn't know into other", () => {
    const usage = claudeContextUsage(
      report([category(undefined, 10), category("compact_buffer", 99, "buffer")]),
      { t3: 0, preset: 0 },
    );
    assert.deepEqual(usage.rows, [{ category: "other", source: "reported", tokens: 10 }]);
  });

  it("reports no threshold while auto-compaction is off", () => {
    const off = { ...report(HAIKU_TURN), isAutoCompactEnabled: false };
    assert.strictEqual(claudeContextUsage(off, { t3: 0, preset: 0 }).autoCompactThreshold, null);
  });
});

describe("recordClaudeSystemPromptText", () => {
  it("remembers estimates for the options object it was given", () => {
    const options = recordClaudeSystemPromptText(
      {},
      { t3: "x".repeat(400), preset: "y".repeat(8) },
    );
    assert.deepEqual(claudeSystemPromptTokens(options), { t3: 100, preset: 2 });
    assert.deepEqual(claudeSystemPromptTokens({}), { t3: 0, preset: 0 });
  });
});
