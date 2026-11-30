import type {
  AgentPreset,
  AgentPresetId,
  ProjectId,
  ServerSettings,
  ThreadToolOverrides,
} from "@t3tools/contracts";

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

/**
 * A new thread's tool switches: the preset's, under any the thread was created with. Applied
 * once at creation, so the thread owns them afterwards and changes them like any other.
 */
export const presetThreadToolOverrides = (
  preset: Pick<AgentPreset, "toolOverrides"> | undefined,
  own: ThreadToolOverrides | undefined,
): ThreadToolOverrides | undefined => {
  const base = preset?.toolOverrides;
  if (base === undefined) return own;
  const mcpServers = { ...base.mcpServers, ...own?.mcpServers };
  const skills = { ...base.skills, ...own?.skills };
  return {
    ...(Object.keys(mcpServers).length === 0 ? {} : { mcpServers }),
    ...(Object.keys(skills).length === 0 ? {} : { skills }),
  };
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
