import type { SDKControlGetContextUsageResponse } from "@anthropic-ai/claude-agent-sdk";
import {
  estimateTextTokens,
  type ThreadContextCategory,
  type ThreadContextRow,
  type ThreadContextRowSource,
} from "@t3tools/contracts";
import type { ProviderAdapterV2ContextUsage } from "@t3tools/provider-core/server/ProviderAdapter";

/** Estimated tokens of the parts of Claude's system prompt that T3 wrote. */
export interface ClaudeSystemPromptTokens {
  readonly t3: number;
  readonly preset: number;
}

// Keyed by the query options object, so the sizes come from the text that was actually sent.
const systemPromptTokensByOptions = new WeakMap<object, ClaudeSystemPromptTokens>();

export function recordClaudeSystemPromptText<Options extends object>(
  options: Options,
  text: { readonly t3: string; readonly preset: string | undefined },
): Options {
  systemPromptTokensByOptions.set(options, {
    t3: estimateTextTokens(text.t3),
    preset: text.preset === undefined ? 0 : estimateTextTokens(text.preset),
  });
  return options;
}

export const claudeSystemPromptTokens = (options: object): ClaudeSystemPromptTokens =>
  systemPromptTokensByOptions.get(options) ?? { t3: 0, preset: 0 };

type ClaudeCategoryId = NonNullable<SDKControlGetContextUsageResponse["categories"][number]["id"]>;

const CATEGORY_BY_CLAUDE_ID: Partial<Record<ClaudeCategoryId, ThreadContextCategory>> = {
  system_tools: "tools",
  mcp_tools: "mcp-tools",
  mcp_instructions: "mcp-instructions",
  custom_agents: "agents",
  memory_files: "memory-files",
  skills: "skills",
  messages: "conversation",
};

/** Claude counts the system prompt as one row; T3's block and the preset's text are split out of it. */
export function claudeContextUsage(
  report: SDKControlGetContextUsageResponse,
  systemPrompt: ClaudeSystemPromptTokens,
): ProviderAdapterV2ContextUsage {
  const rows = new Map<string, ThreadContextRow>();
  const add = (category: ThreadContextCategory, tokens: number, source: ThreadContextRowSource) => {
    if (tokens <= 0) return;
    const key = `${category}:${source}`;
    rows.set(key, { category, source, tokens: (rows.get(key)?.tokens ?? 0) + tokens });
  };
  let deferredToolTokens = 0;
  for (const category of report.categories) {
    // Claude's types say to classify on `kind` and `id`, never on the English name.
    if (category.kind === "deferred") {
      deferredToolTokens += category.tokens;
      continue;
    }
    if (category.kind !== "used") continue;
    if (category.id === "system_prompt") {
      const t3 = Math.min(systemPrompt.t3, category.tokens);
      const preset = Math.min(systemPrompt.preset, category.tokens - t3);
      add("t3-instructions", t3, "estimated");
      add("preset-instructions", preset, "estimated");
      add(
        "base-prompt",
        category.tokens - t3 - preset,
        t3 + preset === 0 ? "reported" : "remainder",
      );
      continue;
    }
    add(
      (category.id === undefined ? undefined : CATEGORY_BY_CLAUDE_ID[category.id]) ?? "other",
      category.tokens,
      "reported",
    );
  }
  return {
    usedTokens: report.totalTokens,
    maxTokens: report.maxTokens,
    autoCompactThreshold: report.isAutoCompactEnabled
      ? (report.autoCompactThreshold ?? null)
      : null,
    deferredToolTokens,
    rows: [...rows.values()],
  };
}
