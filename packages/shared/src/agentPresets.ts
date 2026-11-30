import type { AgentPreset, AgentPresetId, ProjectId, ServerSettings } from "@t3tools/contracts";

import { type LegacyProjectSettingsFields, resolveProjectSettings } from "./projectSettings.ts";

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
  projectId: ProjectId | null,
): AgentPresetId | undefined => {
  const presetId = resolveProjectSettings(settings, projectId).settings.defaultPresetId;
  return presetId !== null && presetById(settings, presetId) !== undefined ? presetId : undefined;
};

/** Presets in name order, for pickers. */
export const sortedPresets = (
  settings: Pick<ServerSettings, "agentPresets">,
): ReadonlyArray<readonly [AgentPresetId, AgentPreset]> =>
  (Object.entries(settings.agentPresets) as Array<[AgentPresetId, AgentPreset]>).sort(
    ([, left], [, right]) => left.name.localeCompare(right.name),
  );

/** A new thread's model and permissions: the default preset's where it sets them, else the project's. */
export const newThreadDefaults = (
  settings: ServerSettings,
  projectId: ProjectId | null,
  project?: LegacyProjectSettingsFields | null,
) => {
  const resolved = resolveProjectSettings(settings, projectId, project).settings;
  const preset = presetById(settings, defaultPresetIdForProject(settings, projectId));
  return {
    modelSelection: preset?.modelSelection ?? resolved.defaultModelSelection,
    runtimeMode: preset?.runtimeMode ?? resolved.defaultRuntimeMode,
  };
};
