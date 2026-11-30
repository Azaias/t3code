import type {
  AgentPreset,
  AgentPresetId,
  OrchestrationV2AppThread,
  ProjectId,
  ServerSettings,
} from "@t3tools/contracts";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";

export const presetById = (
  settings: Pick<ServerSettings, "agentPresets">,
  presetId: AgentPresetId | null | undefined,
): AgentPreset | undefined =>
  presetId != null && Object.hasOwn(settings.agentPresets, presetId)
    ? settings.agentPresets[presetId]
    : undefined;

/** The project's default preset, or undefined when none is set or it was deleted. */
export const defaultPresetIdForProject = (
  settings: ServerSettings,
  projectId: ProjectId,
): AgentPresetId | undefined => {
  const presetId = resolveProjectSettings(settings, projectId).settings.defaultPresetId;
  return presetId !== null && presetById(settings, presetId) !== undefined ? presetId : undefined;
};

/** Absent keeps the thread's preset; null clears it. */
export const withThreadPreset = (
  thread: OrchestrationV2AppThread,
  presetId: AgentPresetId | null | undefined,
): OrchestrationV2AppThread => {
  if (presetId === undefined) return thread;
  const { presetId: _previous, ...rest } = thread;
  return presetId === null ? rest : { ...rest, presetId };
};
