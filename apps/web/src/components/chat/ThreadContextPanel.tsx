import {
  contextCacheHitRate,
  deriveContextTurns,
  type ContextTurn,
} from "@t3tools/client-runtime/state/context-breakdown";
import type {
  ProviderTurnId,
  ScopedThreadRef,
  ThreadContextCategory,
  ThreadContextRow,
  ThreadContextRowSource,
} from "@t3tools/contracts";
import { msg, useGT, useLocale, useMessages } from "gt-react";
import { RefreshCw } from "lucide-react";
import { type ReactNode, useEffect } from "react";

import { formatContextWindowTokens } from "../../lib/contextWindow";
import { cn } from "../../lib/utils";
import { contextBreakdownEnvironment } from "../../state/contextBreakdown";
import { useQuietThreadProjection, useQuietThreadVisibleTurnItems } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const TURN_LIMIT = 40;

// Fixed series order, so a group keeps its color whichever groups are present; "other" stays neutral.
const GROUPS = [
  {
    id: "instructions",
    label: msg("Instructions"),
    swatch: "bg-chart-1",
    categories: ["base-prompt", "t3-instructions", "preset-instructions"],
  },
  {
    id: "tools",
    label: msg("Tools"),
    swatch: "bg-chart-2",
    categories: ["tools", "mcp-tools", "mcp-instructions"],
  },
  {
    id: "skills",
    label: msg("Skills and memory"),
    swatch: "bg-chart-3",
    categories: ["skills", "memory-files", "agents"],
  },
  {
    id: "attachments",
    label: msg("Attachments"),
    swatch: "bg-chart-4",
    categories: ["attachments"],
  },
  {
    id: "conversation",
    label: msg("Conversation"),
    swatch: "bg-chart-5",
    categories: ["conversation"],
  },
  {
    id: "other",
    label: msg("Other", { $context: "context window category" }),
    swatch: "bg-muted-foreground/60",
    categories: ["other"],
  },
] as const satisfies ReadonlyArray<{
  readonly id: string;
  readonly label: ReturnType<typeof msg>;
  readonly swatch: string;
  readonly categories: ReadonlyArray<ThreadContextCategory>;
}>;

const CATEGORY_LABELS = {
  "base-prompt": msg("Provider's system prompt"),
  "t3-instructions": msg("T3 Code instructions"),
  "preset-instructions": msg("Preset instructions"),
  tools: msg("Built-in tools"),
  "mcp-tools": msg("MCP tools"),
  "mcp-instructions": msg("MCP server instructions"),
  skills: msg("Skills"),
  "memory-files": msg("Memory files"),
  agents: msg("Custom agents"),
  attachments: msg("Images and context chips"),
  conversation: msg("Conversation"),
  other: msg("Other", { $context: "context window category" }),
} satisfies Record<ThreadContextCategory, ReturnType<typeof msg>>;

const SOURCE_LABELS = {
  reported: msg("Reported", { $context: "context token count source" }),
  estimated: msg("Estimated", { $context: "context token count source" }),
  remainder: msg("Remainder", { $context: "context token count source" }),
} satisfies Record<ThreadContextRowSource, ReturnType<typeof msg>>;

const OTHER_GROUP = GROUPS[5];

const groupOf = (category: ThreadContextCategory) =>
  GROUPS.find((group) => (group.categories as ReadonlyArray<string>).includes(category)) ??
  OTHER_GROUP;

function sortedRows(rows: ReadonlyArray<ThreadContextRow>): ReadonlyArray<ThreadContextRow> {
  const order = GROUPS.flatMap((group) => group.categories as ReadonlyArray<string>);
  return [...rows].sort(
    (left, right) => order.indexOf(left.category) - order.indexOf(right.category),
  );
}

/** What fills the thread's context window, asked for only while this tab is visible. */
export function ThreadContextPanel({
  threadRef,
  visible,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly visible: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const breakdown = useEnvironmentQuery(
    visible
      ? contextBreakdownEnvironment.breakdown({
          environmentId: threadRef.environmentId,
          input: { threadId: threadRef.threadId },
        })
      : null,
  );
  const projection = useQuietThreadProjection(threadRef)?.projection ?? null;
  const visibleItems = useQuietThreadVisibleTurnItems(threadRef);
  const providerThreadId = projection?.thread.activeProviderThreadId ?? null;
  const compactedTurnIds = new Set<ProviderTurnId>();
  for (const { item } of visibleItems) {
    if (item.type === "compaction" && item.providerTurnId !== null) {
      compactedTurnIds.add(item.providerTurnId);
    }
  }
  const turns = deriveContextTurns({
    providerTurns: projection?.providerTurns ?? [],
    providerThreadId,
    compactedTurnIds,
    limit: TURN_LIMIT,
  });
  const settledTurns = (projection?.providerTurns ?? []).filter(
    (turn) => turn.status !== "pending" && turn.status !== "running",
  ).length;
  const refresh = breakdown.refresh;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the server's count changes when a turn settles, which no client state carries.
  useEffect(() => {
    if (visible && settledTurns > 0) refresh();
  }, [visible, settledTurns, refresh]);

  const data = breakdown.data;
  const usedTokens = data?.usedTokens ?? null;
  const maxTokens = data?.maxTokens != null && data.maxTokens > 0 ? data.maxTokens : null;
  const threshold = data?.autoCompactThreshold ?? null;
  const rows = data === null ? [] : sortedRows(data.rows);
  const rowTotal = rows.reduce((sum, row) => sum + row.tokens, 0);
  const scale = maxTokens ?? Math.max(rowTotal, 1);
  const lastTurn = turns.at(-1);
  const cacheHitRate = contextCacheHitRate(turns);
  const percent = (value: number) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(value);
  const tokens = (value: number) => value.toLocaleString(locale);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="font-medium text-sm text-foreground tabular-nums">
            {usedTokens === null
              ? gt("No usage reported yet")
              : maxTokens === null
                ? gt("{used} tokens", { used: formatContextWindowTokens(usedTokens) })
                : gt("{used} of {max} tokens ({percent})", {
                    used: formatContextWindowTokens(usedTokens),
                    max: formatContextWindowTokens(maxTokens),
                    percent: percent(usedTokens / maxTokens),
                  })}
          </span>
          {usedTokens !== null && threshold !== null && threshold > usedTokens ? (
            <span className="text-muted-foreground">
              {gt("Auto-compacts in {tokens} tokens", {
                tokens: formatContextWindowTokens(threshold - usedTokens),
              })}
            </span>
          ) : null}
          {data !== null ? (
            <span className="text-muted-foreground">
              {data.basis === "provider"
                ? gt("Counted by the running session.")
                : gt("Estimated: the session isn't running, or its provider reports only a total.")}
            </span>
          ) : null}
        </div>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={gt("Refresh")}
          disabled={breakdown.isPending}
          onClick={() => refresh()}
        >
          <RefreshCw className={cn("size-3.5", breakdown.isPending && "animate-spin")} />
        </Button>
      </div>

      {breakdown.error !== null ? (
        <p className="mt-3 text-error-foreground">{breakdown.error}</p>
      ) : null}

      {rows.length > 0 ? (
        <>
          <div
            className="mt-3 flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted-foreground/15"
            role="img"
            aria-label={gt("Context window breakdown")}
          >
            {GROUPS.map((group) => {
              const groupTokens = rows
                .filter((row) => groupOf(row.category).id === group.id)
                .reduce((sum, row) => sum + row.tokens, 0);
              if (groupTokens === 0) return null;
              return (
                <Tooltip key={group.id}>
                  <TooltipTrigger
                    render={
                      <span
                        className={cn("h-full first:rounded-s-full", group.swatch)}
                        style={{ width: `max(${(groupTokens / scale) * 100}%, 4px)` }}
                      />
                    }
                  />
                  <TooltipPopup>
                    {gt("{group}: {tokens} tokens", {
                      group: m(group.label),
                      tokens: tokens(groupTokens),
                    })}
                  </TooltipPopup>
                </Tooltip>
              );
            })}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
            {GROUPS.filter((group) =>
              rows.some((row) => groupOf(row.category).id === group.id),
            ).map((group) => (
              <li key={group.id} className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", group.swatch)} />
                {m(group.label)}
              </li>
            ))}
          </ul>

          <table className="mt-3 w-full border-collapse">
            <thead className="sr-only">
              <tr>
                <th>{gt("Category")}</th>
                <th>{gt("Source")}</th>
                <th>{gt("Tokens")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.category}:${row.source}`} className="h-6">
                  <td className="pe-2">
                    <span className="flex items-center gap-1.5 text-foreground/90">
                      <span
                        className={cn("size-2 shrink-0 rounded-full", groupOf(row.category).swatch)}
                      />
                      {m(CATEGORY_LABELS[row.category])}
                    </span>
                  </td>
                  <td className="pe-2 text-muted-foreground">{m(SOURCE_LABELS[row.source])}</td>
                  <td className="text-end tabular-nums text-foreground/90">{tokens(row.tokens)}</td>
                </tr>
              ))}
              {maxTokens !== null && usedTokens !== null && maxTokens > usedTokens ? (
                <tr className="h-6 text-muted-foreground">
                  <td className="pe-2">
                    <span className="flex items-center gap-1.5">
                      <span className="size-2 shrink-0 rounded-full bg-muted-foreground/20" />
                      {gt("Free space")}
                    </span>
                  </td>
                  <td />
                  <td className="text-end tabular-nums">{tokens(maxTokens - usedTokens)}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
          {data !== null && data.deferredToolTokens > 0 ? (
            <p className="mt-2 text-muted-foreground">
              {gt(
                "{tokens} more tokens of tool definitions load only when the agent searches for them.",
                { tokens: tokens(data.deferredToolTokens) },
              )}
            </p>
          ) : null}
          {rows.some((row) => row.source === "estimated") ? (
            <p className="mt-1 text-muted-foreground">
              {gt(
                "Estimates count about four characters per token. Files you attach reach the agent as paths, so they count only once it reads them.",
              )}
            </p>
          ) : null}
        </>
      ) : null}

      {turns.length > 0 ? (
        <section className="mt-5" aria-labelledby="thread-context-turns-heading">
          <h3 id="thread-context-turns-heading" className="font-medium text-foreground">
            {gt("Context by turn")}
          </h3>
          <TurnChart
            turns={turns}
            maxTokens={maxTokens}
            threshold={threshold}
            label={(turn) => turnTooltip(turn)}
          />
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
            {lastTurn !== undefined ? (
              <>
                <dt className="text-muted-foreground">{gt("Last turn input")}</dt>
                <dd className="text-end tabular-nums">
                  {lastTurn.inputTokens === null ? "–" : tokens(lastTurn.inputTokens)}
                </dd>
                <dt className="text-muted-foreground">{gt("Read from cache")}</dt>
                <dd className="text-end tabular-nums">
                  {lastTurn.cachedInputTokens === null ? "–" : tokens(lastTurn.cachedInputTokens)}
                </dd>
                <dt className="text-muted-foreground">{gt("Last turn output")}</dt>
                <dd className="text-end tabular-nums">
                  {lastTurn.outputTokens === null ? "–" : tokens(lastTurn.outputTokens)}
                </dd>
                <dt className="text-muted-foreground">{gt("Reasoning")}</dt>
                <dd className="text-end tabular-nums">
                  {lastTurn.reasoningTokens === null ? "–" : tokens(lastTurn.reasoningTokens)}
                </dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">
              {gt("Cache hit rate, {count, plural, one {last turn} other {last {count} turns}}", {
                count: turns.length,
              })}
            </dt>
            <dd className="text-end tabular-nums">
              {cacheHitRate === null ? "–" : percent(cacheHitRate)}
            </dd>
          </dl>
        </section>
      ) : null}
    </div>
  );

  function turnTooltip(turn: ContextTurn) {
    return (
      <span className="flex flex-col">
        <span className="text-foreground">
          {turn.usedTokens === null
            ? gt("Turn {ordinal}", { ordinal: turn.ordinal })
            : gt("Turn {ordinal}: {tokens} tokens in context", {
                ordinal: turn.ordinal,
                tokens: tokens(turn.usedTokens),
              })}
        </span>
        {turn.inputTokens !== null ? (
          <span className="text-muted-foreground">
            {gt("Input {input}, from cache {cached}", {
              input: tokens(turn.inputTokens),
              cached: tokens(turn.cachedInputTokens ?? 0),
            })}
          </span>
        ) : null}
        {turn.outputTokens !== null ? (
          <span className="text-muted-foreground">
            {gt("Output {output}, reasoning {reasoning}", {
              output: tokens(turn.outputTokens),
              reasoning: tokens(turn.reasoningTokens ?? 0),
            })}
          </span>
        ) : null}
        {turn.compacted ? (
          <span className="text-muted-foreground">{gt("Compacted after this turn")}</span>
        ) : null}
      </span>
    );
  }
}

/** One bar per turn: how full the context was. The dashed line marks auto-compaction. */
function TurnChart({
  turns,
  maxTokens,
  threshold,
  label,
}: {
  readonly turns: ReadonlyArray<ContextTurn>;
  readonly maxTokens: number | null;
  readonly threshold: number | null;
  readonly label: (turn: ContextTurn) => ReactNode;
}) {
  const gt = useGT();
  const peak = Math.max(maxTokens ?? 0, ...turns.map((turn) => turn.usedTokens ?? 0), 1);
  return (
    <div
      className="relative mt-2 flex h-24 items-end gap-0.5 border-b border-border"
      role="img"
      aria-label={gt(
        "Context used by {count, plural, one {the last turn} other {each of the last {count} turns}}",
        { count: turns.length },
      )}
    >
      {threshold !== null && threshold < peak ? (
        <span
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted-foreground/50"
          style={{ bottom: `${(threshold / peak) * 100}%` }}
        />
      ) : null}
      {turns.map((turn) => (
        <Tooltip key={turn.providerTurnId}>
          <TooltipTrigger
            render={
              <span
                tabIndex={0}
                className="relative flex h-full min-w-1 max-w-4 flex-1 items-end outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              />
            }
          >
            <span
              className="w-full rounded-t-sm bg-chart-5"
              style={{ height: `${((turn.usedTokens ?? 0) / peak) * 100}%` }}
            />
            {turn.compacted ? (
              <span className="absolute -bottom-2.5 start-1/2 size-1.5 -translate-x-1/2 rounded-full bg-foreground/70" />
            ) : null}
          </TooltipTrigger>
          <TooltipPopup>{label(turn)}</TooltipPopup>
        </Tooltip>
      ))}
    </div>
  );
}
