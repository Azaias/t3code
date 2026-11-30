import type { AgentPresetId } from "@t3tools/contracts";
import { sortedPresets } from "@t3tools/shared/agentPresets";
import { T, useGT } from "gt-react";

import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { useSettingsScope } from "./SettingsScopeContext";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";

const NO_PRESET = "none";

/** The preset new threads start on. Hidden until the environment has a preset. */
export function DefaultPresetSettingRow() {
  const gt = useGT();
  const { scope } = useSettingsScope();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const mixed = useScopedSettingsMixed(["defaultPresetId"]);
  const presets = sortedPresets(settings);
  if (presets.length === 0) return null;
  const isProjectScope = scope.kind === "project" || scope.kind === "checkout";
  const current =
    settings.defaultPresetId !== null &&
    Object.hasOwn(settings.agentPresets, settings.defaultPresetId)
      ? settings.defaultPresetId
      : null;
  const label = (presetId: AgentPresetId | null) => {
    const preset = presetId === null ? undefined : settings.agentPresets[presetId];
    return preset ? `${preset.icon ? `${preset.icon} ` : ""}${preset.name}` : gt("No preset");
  };
  return (
    <SettingsRow
      serverScoped
      settingKeys={["defaultPresetId"]}
      mixed={mixed}
      id="default-preset"
      title={gt("Preset")}
      description={
        isProjectScope
          ? gt("Preset for new threads in this project. It sets their model and permissions.")
          : gt(
              "Preset for new threads. It sets their model and permissions. Projects can override it.",
            )
      }
      resetAction={
        settings.defaultPresetId !== null ? (
          <SettingResetButton
            ariaLabel={gt("Reset default preset to none")}
            onClick={() => updateSettings({ defaultPresetId: null })}
          />
        ) : null
      }
      control={
        <Select
          value={mixed ? null : (current ?? NO_PRESET)}
          onValueChange={(value) => {
            if (value === null) return;
            updateSettings({
              defaultPresetId: value === NO_PRESET ? null : (value as AgentPresetId),
            });
          }}
        >
          <SelectTrigger size="sm" aria-label={gt("Default preset")}>
            <SelectValue>
              {mixed ? gt("Mixed", { $context: "values differ across targets" }) : label(current)}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            <SelectItem value={NO_PRESET}>
              <T>No preset</T>
            </SelectItem>
            {presets.map(([id]) => (
              <SelectItem key={id} value={id}>
                {label(id)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}
