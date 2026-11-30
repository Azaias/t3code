import type { AgentPresetId, OrchestrationV2AppThread } from "@t3tools/contracts";

/** Absent keeps the thread's preset; null clears it. */
export const withThreadPreset = (
  thread: OrchestrationV2AppThread,
  presetId: AgentPresetId | null | undefined,
): OrchestrationV2AppThread => {
  if (presetId === undefined) return thread;
  const { presetId: _previous, ...rest } = thread;
  return presetId === null ? rest : { ...rest, presetId };
};
