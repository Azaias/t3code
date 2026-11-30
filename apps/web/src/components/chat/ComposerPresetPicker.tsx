import type {
  AgentPresetId,
  EnvironmentId,
  ProviderInstanceId,
  RuntimeMode,
} from "@t3tools/contracts";
import { defaultPresetIdForProject, presetById, sortedPresets } from "@t3tools/shared/agentPresets";
import { T, useGT } from "gt-react";
import { BookmarkIcon } from "lucide-react";

import {
  type ComposerThreadTarget,
  composerTargetKey,
  useComposerDraftStore,
} from "../../composerDraftStore";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { useComposerPresetStore } from "../../presets/composerPresetStore";
import { useQuietThreadShell } from "../../state/entities";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuTrigger,
} from "../ui/menu";
import { toastManager } from "../ui/toast";
import { ComposerControl, type ComposerControlSize } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";

const NO_PRESET = "none";

/**
 * Picks the thread's preset: its model, permission mode and instructions together. Hidden until
 * the environment has a preset.
 */
export function ComposerPresetPicker(props: {
  readonly environmentId: EnvironmentId;
  readonly composerDraftTarget: ComposerThreadTarget;
  readonly size: ComposerControlSize;
  readonly disabled: boolean;
  readonly getModelDisabledReason: (instanceId: ProviderInstanceId, model: string) => string | null;
  readonly onProviderModelSelect: (
    instanceId: ProviderInstanceId,
    model: string,
    options?: { focusComposer?: boolean },
  ) => void;
  readonly onRuntimeModeChange: (mode: RuntimeMode) => void;
}) {
  const gt = useGT();
  const menuProps = useComposerMenuProps();
  const settings = useEnvironmentSettings(props.environmentId);
  const target = props.composerDraftTarget;
  const targetKey = composerTargetKey(target);
  const serverRef = typeof target === "string" ? null : target;
  const shell = useQuietThreadShell(serverRef);
  const draftProjectId = useComposerDraftStore((store) =>
    typeof target === "string" ? (store.getDraftSession(target)?.projectId ?? null) : null,
  );
  const draftChoice = useComposerPresetStore((store) =>
    Object.hasOwn(store.presetByTargetKey, targetKey)
      ? store.presetByTargetKey[targetKey]
      : undefined,
  );
  const setDraftPreset = useComposerPresetStore((store) => store.setPreset);
  const setModelSelection = useOrchestrationCommand(threadEnvironment.setModelSelection, {
    label: "change preset",
  });

  const presets = sortedPresets(settings);
  if (presets.length === 0) return null;

  // A server thread may be shown while its draft is still the composer target.
  const isServerThread = shell !== null && serverRef !== null;
  const activeId: AgentPresetId | null = isServerThread
    ? (shell.source.presetId ?? null)
    : draftChoice !== undefined
      ? draftChoice
      : (defaultPresetIdForProject(settings, draftProjectId) ?? null);
  const active = presetById(settings, activeId);
  const defaultId = defaultPresetIdForProject(
    settings,
    isServerThread ? shell.projectId : draftProjectId,
  );

  const pick = (presetId: AgentPresetId | null) => {
    const preset = presetById(settings, presetId);
    if (preset) {
      const { instanceId, model } = preset.modelSelection;
      const reason = props.getModelDisabledReason(instanceId, model);
      if (reason) {
        toastManager.add({ type: "warning", title: gt("Preset not applied"), description: reason });
        return;
      }
      props.onProviderModelSelect(instanceId, model, { focusComposer: false });
      // The pick above keeps remembered options; the preset's own options replace them.
      useComposerDraftStore.getState().setModelSelection(target, preset.modelSelection, {
        explicit: true,
        replaceOptions: true,
      });
      if (preset.runtimeMode !== undefined) props.onRuntimeModeChange(preset.runtimeMode);
    }
    if (!isServerThread) {
      setDraftPreset(targetKey, presetId);
      return;
    }
    // Another instance still switches with the next message, as a model pick does.
    const sameInstance = preset?.modelSelection.instanceId === shell.modelSelection.instanceId;
    const modelSelection = preset && sameInstance ? preset.modelSelection : shell.modelSelection;
    void setModelSelection({
      environmentId: serverRef.environmentId,
      input: { threadId: serverRef.threadId, modelSelection, presetId },
    }).then((result) => {
      if (result._tag === "Success" && preset && sameInstance) {
        useComposerDraftStore.getState().releaseModelSelection(serverRef, preset.modelSelection);
      }
    });
  };

  return (
    <Menu>
      <MenuTrigger
        render={<ComposerControl size={props.size} disabled={props.disabled} />}
        aria-label={
          active
            ? gt("Preset: {name}", { name: active.name })
            : gt("Preset: none", { $context: "no preset is applied to the thread" })
        }
        data-composer-preset-picker
      >
        {active?.icon ? (
          <span className="shrink-0" aria-hidden="true">
            {active.icon}
          </span>
        ) : (
          <BookmarkIcon className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className="max-w-32 truncate" data-composer-control-label>
          {active ? active.name : <T>Preset</T>}
        </span>
      </MenuTrigger>
      <MenuPopup align="start" side="top" {...menuProps}>
        <MenuGroup>
          <MenuGroupLabel>
            <T>Preset</T>
          </MenuGroupLabel>
          <MenuRadioGroup
            value={activeId ?? NO_PRESET}
            onValueChange={(value) => pick(value === NO_PRESET ? null : (value as AgentPresetId))}
          >
            <MenuRadioItem value={NO_PRESET} closeOnClick>
              <span className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate">
                  <T>No preset</T>
                </span>
                <MenuRadioItemIndicator />
              </span>
            </MenuRadioItem>
            {presets.map(([id, preset]) => (
              <MenuRadioItem key={id} value={id} closeOnClick>
                <span className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate">
                    {preset.icon ? `${preset.icon} ` : ""}
                    {preset.name}
                  </span>
                  {id === defaultId ? (
                    <span className="text-muted-foreground/70 text-xs">
                      {gt("Default", { $context: "marks the default option" })}
                    </span>
                  ) : null}
                  <MenuRadioItemIndicator />
                </span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
