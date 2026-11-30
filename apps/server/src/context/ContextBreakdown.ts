import {
  estimateTextTokens,
  type OrchestrationV2ProviderThread,
  type OrchestrationV2ProviderTurn,
  type OrchestrationV2TurnItem,
  type ThreadContextBreakdown,
  ThreadContextBreakdownError,
  type ThreadContextRow,
  type ThreadId,
} from "@t3tools/contracts";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import { T3_CODE_ORCHESTRATION_INSTRUCTIONS } from "@t3tools/provider-core/server/orchestrationInstructions";
import { buildRuntimeInstructions } from "@t3tools/provider-core/server/runtimeInstructions";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import * as ProviderSessionManager from "../orchestration-v2/ProviderSessionManager.ts";
import { RuntimePolicyV2 } from "../orchestration-v2/RuntimePolicy.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";

/** Answers on request only; nothing here is pushed with thread events. */
export class ContextBreakdown extends Context.Service<
  ContextBreakdown,
  {
    readonly forThread: (
      threadId: ThreadId,
    ) => Effect.Effect<ThreadContextBreakdown, ThreadContextBreakdownError>;
  }
>()("t3/context/ContextBreakdown") {}

// Claude scales images to about 1.15 megapixels, about 1,600 tokens; smaller images cost less.
export const IMAGE_TOKENS_ESTIMATE = 1_600;

type ContextItem = Extract<
  OrchestrationV2TurnItem,
  { readonly type: "user_message" | "compaction" }
>;

const itemTime = (item: OrchestrationV2TurnItem) =>
  DateTime.toEpochMillis(item.completedAt ?? item.startedAt ?? item.updatedAt);

const onProviderThread = (
  item: OrchestrationV2TurnItem,
  providerThread: Pick<OrchestrationV2ProviderThread, "id"> | null,
) =>
  providerThread === null ||
  item.providerThreadId === null ||
  item.providerThreadId === providerThread.id;

const latestCompaction = (
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  providerThread: Pick<OrchestrationV2ProviderThread, "id"> | null,
) => {
  let latest: Extract<ContextItem, { readonly type: "compaction" }> | undefined;
  for (const item of items) {
    if (item.type !== "compaction" || item.status !== "completed") continue;
    if (!onProviderThread(item, providerThread)) continue;
    if (latest === undefined || itemTime(item) > itemTime(latest)) latest = item;
  }
  return latest;
};

/**
 * Images and context chips sent since the conversation last compacted. Other files reach
 * agents as paths, so they cost context only when read, and that lands in the conversation.
 */
export function attachmentTokensSinceCompaction(
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  providerThread: Pick<OrchestrationV2ProviderThread, "id"> | null,
): number {
  const compaction = latestCompaction(items, providerThread);
  const since = compaction === undefined ? -Infinity : itemTime(compaction);
  let tokens = 0;
  for (const item of items) {
    if (item.type !== "user_message" || !onProviderThread(item, providerThread)) continue;
    if (itemTime(item) <= since) continue;
    tokens +=
      item.attachments.filter((attachment) => attachment.type === "image").length *
      IMAGE_TOKENS_ESTIMATE;
    const records = item.context?.records ?? [];
    if (records.length > 0) tokens += estimateTextTokens(JSON.stringify(records));
  }
  return tokens;
}

/** The thread's last reported fill, or the size a later compaction left it at. */
export function latestReportedUsage(input: {
  readonly providerThread: OrchestrationV2ProviderThread | null;
  readonly providerTurns: ReadonlyArray<OrchestrationV2ProviderTurn>;
  readonly items: ReadonlyArray<OrchestrationV2TurnItem>;
}): Pick<ThreadContextBreakdown, "usedTokens" | "maxTokens" | "autoCompactThreshold"> {
  const { providerThread } = input;
  let usage: OrchestrationV2ProviderTurn["tokenUsage"];
  for (const turn of input.providerTurns) {
    if (turn.tokenUsage === undefined) continue;
    if (providerThread !== null && turn.providerThreadId !== providerThread.id) continue;
    if (usage === undefined || Date.parse(turn.tokenUsage.updatedAt) >= Date.parse(usage.updatedAt))
      usage = turn.tokenUsage;
  }
  const threadUsage = providerThread?.contextUsage ?? undefined;
  const maxTokens = usage?.maxTokens ?? threadUsage?.maxTokens ?? null;
  const autoCompactThreshold =
    usage?.autoCompactThreshold ?? threadUsage?.autoCompactThreshold ?? null;
  const compaction = latestCompaction(input.items, providerThread);
  if (
    compaction?.afterTokenCount !== undefined &&
    (usage === undefined || itemTime(compaction) > Date.parse(usage.updatedAt))
  ) {
    return { usedTokens: compaction.afterTokenCount, maxTokens, autoCompactThreshold };
  }
  return {
    usedTokens: usage?.usedTokens ?? threadUsage?.usedTokens ?? null,
    maxTokens,
    autoCompactThreshold,
  };
}

/** Rows sum to the used total whenever one is known; the remainder row absorbs the rest. */
export function composeContextBreakdown(input: {
  readonly threadId: ThreadId;
  readonly measuredAt: DateTime.Utc;
  readonly report: ProviderAdapter.ProviderAdapterV2ContextUsage | undefined;
  readonly attachmentTokens: number;
  readonly fallback: Pick<
    ThreadContextBreakdown,
    "usedTokens" | "maxTokens" | "autoCompactThreshold"
  > & {
    readonly t3Tokens: number;
    readonly presetTokens: number;
  };
}): ThreadContextBreakdown {
  const { report, attachmentTokens } = input;
  if (report !== undefined) {
    const rows = report.rows.flatMap((row): ReadonlyArray<ThreadContextRow> => {
      if (row.category !== "conversation" || row.source !== "reported") return [row];
      const carved = Math.min(attachmentTokens, row.tokens);
      if (carved === 0) return [row];
      return [
        { category: "attachments", tokens: carved, source: "estimated" },
        { category: "conversation", tokens: row.tokens - carved, source: "remainder" },
      ];
    });
    return {
      threadId: input.threadId,
      basis: "provider",
      usedTokens: report.usedTokens,
      maxTokens: report.maxTokens,
      autoCompactThreshold: report.autoCompactThreshold,
      deferredToolTokens: report.deferredToolTokens,
      rows,
      measuredAt: input.measuredAt,
    };
  }
  const { fallback } = input;
  const estimated: Array<ThreadContextRow> = [
    { category: "t3-instructions", tokens: fallback.t3Tokens, source: "estimated" },
    { category: "preset-instructions", tokens: fallback.presetTokens, source: "estimated" },
    { category: "attachments", tokens: attachmentTokens, source: "estimated" },
  ].filter((row): row is ThreadContextRow => row.tokens > 0);
  const known = estimated.reduce((sum, row) => sum + row.tokens, 0);
  const rows =
    fallback.usedTokens === null || fallback.usedTokens <= known
      ? estimated
      : [
          ...estimated,
          {
            category: "conversation" as const,
            tokens: fallback.usedTokens - known,
            source: "remainder" as const,
          },
        ];
  return {
    threadId: input.threadId,
    basis: "estimate",
    usedTokens: fallback.usedTokens,
    maxTokens: fallback.maxTokens,
    autoCompactThreshold: fallback.autoCompactThreshold,
    deferredToolTokens: 0,
    rows,
    measuredAt: input.measuredAt,
  };
}

const make = Effect.gen(function* () {
  const threadManagement = yield* ThreadManagementService.ThreadManagementService;
  const providerSessions = yield* ProviderSessionManager.ProviderSessionManagerV2;
  const runtimePolicy = yield* RuntimePolicyV2;

  // A stopped session, or one that can't report, falls back to estimates; it is never started.
  const readProviderReport = Effect.fn("ContextBreakdown.readProviderReport")(function* (
    providerThread: OrchestrationV2ProviderThread,
  ) {
    if (providerThread.providerSessionId === null) return undefined;
    const runtime = Option.getOrUndefined(
      yield* providerSessions
        .get(providerThread.providerSessionId)
        .pipe(Effect.orElseSucceed(() => Option.none())),
    );
    if (runtime?.readContextUsage === undefined) return undefined;
    return yield* runtime.readContextUsage({ providerThread }).pipe(
      Effect.tapError((cause) =>
        Effect.logDebug("The provider couldn't report its context usage.", { cause }),
      ),
      Effect.orElseSucceed(() => undefined),
    );
  });

  // The same resolution a new session gets: its folders and the preset text it would send.
  const estimatedInstructionTokens = Effect.fn("ContextBreakdown.estimatedInstructionTokens")(
    function* (
      thread: Effect.Success<ReturnType<typeof threadManagement.getThreadRecords>>["thread"],
    ) {
      const policy = yield* runtimePolicy
        .resolve({ thread, modelSelection: thread.modelSelection })
        .pipe(Effect.orElseSucceed(() => undefined));
      return {
        // Each harness words its block a little differently; the shared core is close enough.
        t3Tokens: estimateTextTokens(
          buildRuntimeInstructions({
            harness: thread.modelSelection.instanceId,
            runtimePolicy: {
              cwd: policy?.cwd ?? thread.worktreePath,
              workspace: policy?.workspace,
            },
          }) + T3_CODE_ORCHESTRATION_INSTRUCTIONS,
        ),
        presetTokens:
          policy?.instructions === undefined ? 0 : estimateTextTokens(policy.instructions.text),
      };
    },
  );

  const forThread = Effect.fn("ContextBreakdown.forThread")(function* (threadId: ThreadId) {
    const records = yield* threadManagement
      .getThreadRecords(threadId, ["providerThreads", "providerTurns", "turnItems"], {
        turnItemTypes: ["user_message", "compaction"],
      })
      .pipe(
        Effect.mapError(
          (cause) =>
            new ThreadContextBreakdownError({
              threadId,
              message: "Couldn't read the thread.",
              cause,
            }),
        ),
      );
    const { thread } = records;
    const providerThread =
      records.providerThreads.find((candidate) => candidate.id === thread.activeProviderThreadId) ??
      null;
    const report = providerThread === null ? undefined : yield* readProviderReport(providerThread);
    const attachmentTokens = attachmentTokensSinceCompaction(records.turnItems, providerThread);
    return composeContextBreakdown({
      threadId,
      measuredAt: yield* DateTime.now,
      report,
      attachmentTokens,
      fallback: {
        ...latestReportedUsage({
          providerThread,
          providerTurns: records.providerTurns,
          items: records.turnItems,
        }),
        ...(report === undefined
          ? yield* estimatedInstructionTokens(thread)
          : { t3Tokens: 0, presetTokens: 0 }),
      },
    });
  });

  return ContextBreakdown.of({ forThread });
});

export const layer = Layer.effect(ContextBreakdown, make);
