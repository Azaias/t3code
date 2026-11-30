import {
  type AgentPreset,
  AgentPresetId,
  type AgentPresetInstructionsMode,
  type AgentPresetInstructionsSource,
  agentInstructionCapabilitiesForDriver,
  type EnvironmentId,
  type ModelSelection,
  type RuntimeMode,
  type ServerProvider,
  type ThreadToolOverrides,
} from "@t3tools/contracts";
import { sortedPresets } from "@t3tools/shared/agentPresets";
import { createModelSelection, pickModelSelection } from "@t3tools/shared/model";
import { T, useGT, useMessages, Var } from "gt-react";
import { MoreVertical, PlusIcon } from "lucide-react";
import { useState } from "react";

import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { getCustomModelOptionsByInstance } from "../../modelSelection";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { type ProviderInstanceEntry, providerInstanceEntriesFor } from "../../providerInstances";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { runtimeModeConfig, runtimeModeOptions } from "../chat/runtimeModeConfig";
import { TraitsPicker } from "../chat/TraitsPicker";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { SETTINGS_PICKER_TRIGGER_CLASSNAME, SettingsRow, SettingsSection } from "./settingsLayout";

type Editing = { readonly id: AgentPresetId; readonly preset: AgentPreset } | "new";

const KEEP_RUNTIME_MODE = "keep";

const newPresetId = (): AgentPresetId =>
  AgentPresetId.make(`preset-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);

/** Lists, adds, edits and removes one environment's presets. */
export function PresetsSettings({
  environmentId,
  environmentLabel,
  providers,
  readOnly,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly readOnly: boolean;
}) {
  const gt = useGT();
  const settings = useEnvironmentSettings(environmentId);
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  const entries = providerInstanceEntriesFor(providers, settings, null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState<AgentPresetId | null>(null);
  const presets = sortedPresets(settings);
  const removingPreset = removing === null ? undefined : settings.agentPresets[removing];
  const fallbackEntry =
    entries.find((entry) => entry.isAvailable && entry.models.length > 0) ??
    entries.find((entry) => entry.models.length > 0);
  const defaultSelection: ModelSelection | null =
    settings.defaultModelSelection ??
    (fallbackEntry?.models[0]
      ? createModelSelection(fallbackEntry.instanceId, fallbackEntry.models[0].slug)
      : null);

  const describe = (preset: AgentPreset) => {
    const entry = entries.find(
      (candidate) => candidate.instanceId === preset.modelSelection.instanceId,
    );
    const modelName =
      entry?.models.find((model) => model.slug === preset.modelSelection.model)?.name ??
      preset.modelSelection.model;
    const capabilities = agentInstructionCapabilitiesForDriver(entry?.driverKind ?? "");
    const parts = [
      entry ? `${entry.displayName} · ${modelName}` : modelName,
      preset.instructionsMode === "none"
        ? null
        : !capabilities.append
          ? gt("Instructions not sent")
          : preset.instructionsMode === "replace" && capabilities.replace
            ? gt("Replaces the system prompt")
            : gt("Appends instructions"),
      preset.outputStyle ? gt("Style: {style}", { style: preset.outputStyle }) : null,
      toolSwitchCount(preset.toolOverrides) > 0
        ? gt("{count, plural, one {{count} tool switch} other {{count} tool switches}}", {
            count: toolSwitchCount(preset.toolOverrides),
          })
        : null,
    ];
    return parts.filter(Boolean).join(" · ");
  };

  return (
    <>
      <SettingsSection
        title={gt("Presets")}
        headerAction={
          !readOnly && defaultSelection !== null ? (
            <Button size="xs" variant="outline" onClick={() => setEditing("new")}>
              <PlusIcon className="size-3" aria-hidden />
              <T>Add preset</T>
            </Button>
          ) : null
        }
      >
        {presets.length === 0 ? (
          <SettingsRow
            title={gt("No presets yet")}
            description={gt(
              "A preset bundles a model, permission mode and instructions you can pick when starting a thread. Set a default for new threads under Threads.",
            )}
          />
        ) : null}
        {presets.map(([id, preset]) => (
          <SettingsRow
            key={id}
            title={
              <span className="inline-flex items-center gap-2">
                {preset.icon ? <span aria-hidden="true">{preset.icon}</span> : null}
                {preset.name}
              </span>
            }
            description={<span className="block truncate">{describe(preset)}</span>}
            control={
              readOnly ? null : (
                <Menu>
                  <MenuTrigger
                    render={
                      <Button
                        size="icon-sm"
                        variant="ghost-muted"
                        aria-label={gt("More actions for {name}", { name: preset.name })}
                      />
                    }
                  >
                    <MoreVertical />
                  </MenuTrigger>
                  <MenuPopup align="end">
                    <MenuItem onClick={() => setEditing({ id, preset })}>
                      <T>Edit</T>
                    </MenuItem>
                    <MenuItem
                      onClick={() =>
                        updateSettings({
                          agentPresets: {
                            [newPresetId()]: {
                              ...preset,
                              name: gt("{name} copy", { name: preset.name }),
                            },
                          },
                        })
                      }
                    >
                      <T>Duplicate</T>
                    </MenuItem>
                    <MenuItem variant="destructive" onClick={() => setRemoving(id)}>
                      <T>Remove</T>
                    </MenuItem>
                  </MenuPopup>
                </Menu>
              )
            }
          />
        ))}
      </SettingsSection>
      {editing !== null && defaultSelection !== null ? (
        <PresetEditorDialog
          environmentId={environmentId}
          entries={entries}
          providers={providers}
          initial={
            editing === "new"
              ? {
                  name: "",
                  modelSelection: defaultSelection,
                  instructionsMode: "none",
                  instructionsSource: "text",
                  instructionsText: "",
                  instructionsFile: "",
                }
              : editing.preset
          }
          isNew={editing === "new"}
          onClose={() => setEditing(null)}
          onSave={(preset) => {
            updateSettings({
              agentPresets: { [editing === "new" ? newPresetId() : editing.id]: preset },
            });
            setEditing(null);
          }}
        />
      ) : null}
      <AlertDialog
        open={removingPreset !== undefined}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T>
                Remove <Var>{removingPreset?.name ?? ""}</Var>?
              </T>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <T>
                Threads on <Var>{environmentLabel}</Var> that use this preset keep their model and
                permissions, and start without its instructions from their next session.
              </T>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              <T>Cancel</T>
            </AlertDialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                if (removing !== null) updateSettings({ agentPresets: { [removing]: null } });
                setRemoving(null);
              }}
            >
              <T>Remove</T>
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}

function PresetEditorDialog({
  environmentId,
  entries,
  providers,
  initial,
  isNew,
  onClose,
  onSave,
}: {
  readonly environmentId: EnvironmentId;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly initial: AgentPreset;
  readonly isNew: boolean;
  readonly onClose: () => void;
  readonly onSave: (preset: AgentPreset) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const settings = useEnvironmentSettings(environmentId);
  const [preset, setPreset] = useState<AgentPreset>(initial);
  const update = (patch: Partial<AgentPreset>) =>
    setPreset((current) => ({ ...current, ...patch }));
  const selection = preset.modelSelection;
  const activeEntry = entries.find((entry) => entry.instanceId === selection.instanceId);
  const capabilities = agentInstructionCapabilitiesForDriver(activeEntry?.driverKind ?? "");
  const providerName = activeEntry?.displayName ?? selection.instanceId;
  const modelOptions = getCustomModelOptionsByInstance(
    settings,
    providers,
    selection.instanceId,
    selection.model,
  );
  const modeUnsupported =
    (preset.instructionsMode === "append" && !capabilities.append) ||
    (preset.instructionsMode === "replace" && !capabilities.replace);
  const instructionsMissing =
    preset.instructionsMode !== "none" &&
    (preset.instructionsSource === "file"
      ? preset.instructionsFile
      : preset.instructionsText
    ).trim().length === 0;
  const canSave = preset.name.trim().length > 0 && !instructionsMissing;
  const modeLabels: Record<AgentPresetInstructionsMode, string> = {
    none: gt("None"),
    append: gt("Append to the system prompt"),
    replace: gt("Replace the system prompt"),
  };

  const save = () => {
    const { outputStyle, icon, runtimeMode, toolOverrides, ...rest } = preset;
    const trimmedStyle = outputStyle?.trim() ?? "";
    const trimmedIcon = icon?.trim() ?? "";
    onSave({
      ...rest,
      name: rest.name.trim(),
      ...(trimmedIcon.length === 0 ? {} : { icon: trimmedIcon }),
      ...(runtimeMode === undefined ? {} : { runtimeMode }),
      ...(trimmedStyle.length === 0 ? {} : { outputStyle: trimmedStyle }),
      ...(toolSwitchCount(toolOverrides) === 0 ? {} : { toolOverrides }),
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? gt("Add preset") : gt("Edit preset")}</DialogTitle>
          <DialogDescription>
            <T>Changes apply to sessions that start after you save.</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-4">
            <div className="grid grid-cols-[4rem_1fr] gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="preset-icon">
                  <T>Icon</T>
                </Label>
                <Input
                  id="preset-icon"
                  value={preset.icon ?? ""}
                  maxLength={4}
                  placeholder="🔎"
                  onChange={(event) => update({ icon: event.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="preset-name">
                  <T>Name</T>
                </Label>
                <Input
                  id="preset-name"
                  value={preset.name}
                  autoFocus={isNew}
                  placeholder={gt("e.g. Reviewer")}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>
                <T>Model</T>
              </Label>
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <ProviderModelPicker
                  environmentId={environmentId}
                  activeInstanceId={selection.instanceId}
                  model={selection.model}
                  lockedProvider={null}
                  instanceEntries={entries}
                  modelOptionsByInstance={modelOptions}
                  triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
                  onInstanceModelChange={(instanceId, model) =>
                    update({ modelSelection: pickModelSelection(selection, instanceId, model) })
                  }
                />
                {activeEntry ? (
                  <TraitsPicker
                    provider={activeEntry.driverKind}
                    models={activeEntry.models}
                    model={selection.model}
                    modelOptions={selection.options ?? []}
                    allowPromptInjectedEffort={false}
                    triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
                    onModelOptionsChange={(options) =>
                      update({
                        modelSelection: createModelSelection(
                          selection.instanceId,
                          selection.model,
                          options,
                        ),
                      })
                    }
                  />
                ) : null}
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>
                <T>Permissions</T>
              </Label>
              <Select
                value={preset.runtimeMode ?? KEEP_RUNTIME_MODE}
                onValueChange={(value) => {
                  if (value === null) return;
                  const { runtimeMode: _previous, ...rest } = preset;
                  setPreset(
                    value === KEEP_RUNTIME_MODE
                      ? rest
                      : { ...rest, runtimeMode: value as RuntimeMode },
                  );
                }}
              >
                <SelectTrigger size="sm" aria-label={gt("Permissions")}>
                  <SelectValue>
                    {preset.runtimeMode === undefined
                      ? gt("Keep the thread's")
                      : m(runtimeModeConfig[preset.runtimeMode].label)}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value={KEEP_RUNTIME_MODE}>
                    <T>Keep the thread's</T>
                  </SelectItem>
                  {runtimeModeOptions.map((mode) => (
                    <SelectItem key={mode} value={mode}>
                      {m(runtimeModeConfig[mode].label)}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>
                <T>Instructions</T>
              </Label>
              <Select
                value={preset.instructionsMode}
                onValueChange={(value) => {
                  if (value !== null)
                    update({ instructionsMode: value as AgentPresetInstructionsMode });
                }}
              >
                <SelectTrigger size="sm" aria-label={gt("Instructions")}>
                  <SelectValue>{modeLabels[preset.instructionsMode]}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {(["none", "append", "replace"] as const).map((mode) => (
                    <SelectItem
                      key={mode}
                      value={mode}
                      disabled={
                        (mode === "append" && !capabilities.append) ||
                        (mode === "replace" && !capabilities.replace)
                      }
                    >
                      {modeLabels[mode]}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              {modeUnsupported ? (
                <p className="text-xs text-warning-foreground">
                  {preset.instructionsMode === "replace" && capabilities.append
                    ? gt("{provider} cannot replace its system prompt, so these are appended.", {
                        provider: providerName,
                      })
                    : gt("{provider} does not take extra instructions, so these are not sent.", {
                        provider: providerName,
                      })}
                </p>
              ) : !capabilities.replace ? (
                <p className="text-xs text-muted-foreground">
                  {capabilities.append
                    ? gt("{provider} can append instructions but not replace its system prompt.", {
                        provider: providerName,
                      })
                    : gt("{provider} does not take extra instructions.", {
                        provider: providerName,
                      })}
                </p>
              ) : null}
            </div>
            {preset.instructionsMode !== "none" ? (
              <div className="grid gap-1.5">
                <Select
                  value={preset.instructionsSource}
                  onValueChange={(value) => {
                    if (value !== null)
                      update({ instructionsSource: value as AgentPresetInstructionsSource });
                  }}
                >
                  <SelectTrigger size="sm" aria-label={gt("Instructions source")}>
                    <SelectValue>
                      {preset.instructionsSource === "file"
                        ? gt("From a file")
                        : gt("Written here")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="text">
                      <T>Written here</T>
                    </SelectItem>
                    <SelectItem value="file">
                      <T>From a file</T>
                    </SelectItem>
                  </SelectPopup>
                </Select>
                {preset.instructionsSource === "file" ? (
                  <>
                    <Input
                      aria-label={gt("Instructions file")}
                      value={preset.instructionsFile}
                      spellCheck={false}
                      placeholder="~/prompts/reviewer.md"
                      onChange={(event) => update({ instructionsFile: event.target.value })}
                    />
                    <p className="text-xs text-muted-foreground">
                      <T>
                        Read when a session starts. Relative paths start at the thread's folder; ~
                        is your home folder.
                      </T>
                    </p>
                  </>
                ) : (
                  <Textarea
                    aria-label={gt("Instructions")}
                    value={preset.instructionsText}
                    rows={6}
                    placeholder={gt("You review code for correctness first, style second…")}
                    onChange={(event) => update({ instructionsText: event.target.value })}
                  />
                )}
              </div>
            ) : null}
            <div className="grid gap-1.5">
              <Label htmlFor="preset-output-style">
                <T>Output style</T>
              </Label>
              <Input
                id="preset-output-style"
                value={preset.outputStyle ?? ""}
                disabled={!capabilities.outputStyle}
                placeholder={capabilities.outputStyle ? gt("e.g. Explanatory") : ""}
                onChange={(event) => update({ outputStyle: event.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                {capabilities.outputStyle
                  ? gt("A built-in Claude style or one from ~/.claude/output-styles.")
                  : gt("Only Claude has output styles.")}
              </p>
            </div>
            <PresetToolSwitches
              environmentId={environmentId}
              value={preset.toolOverrides}
              onChange={(toolOverrides) => {
                const { toolOverrides: _previous, ...rest } = preset;
                setPreset(toolOverrides === undefined ? rest : { ...rest, toolOverrides });
              }}
            />
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="outline" onClick={onClose}>
            <T>Cancel</T>
          </Button>
          <Button disabled={!canSave} onClick={save}>
            <T>Save</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

const toolSwitchCount = (overrides: ThreadToolOverrides | undefined) =>
  Object.keys(overrides?.mcpServers ?? {}).length + Object.keys(overrides?.skills ?? {}).length;

type ToolSwitch = "inherit" | "on" | "off";

/** MCP servers and skills a thread started on the preset turns on or off. */
function PresetToolSwitches({
  environmentId,
  value,
  onChange,
}: {
  readonly environmentId: EnvironmentId;
  readonly value: ThreadToolOverrides | undefined;
  readonly onChange: (next: ThreadToolOverrides | undefined) => void;
}) {
  const gt = useGT();
  const tools = useEnvironmentQuery(serverEnvironment.toolsList({ environmentId, input: {} }));
  const rows = [
    ...(tools.data?.mcpServers ?? []).map((server) => ({
      kind: "mcpServers" as const,
      name: server.name,
      settingsEnabled: server.settingsEnabled,
    })),
    ...(tools.data?.skills ?? []).map((skill) => ({
      kind: "skills" as const,
      name: skill.name,
      settingsEnabled: skill.settingsEnabled,
    })),
  ];
  if (rows.length === 0) return null;

  const set = (kind: "mcpServers" | "skills", name: string, state: ToolSwitch) => {
    const kept = Object.entries(value?.[kind] ?? {}).filter(([key]) => key !== name);
    const switches = Object.fromEntries(
      state === "inherit" ? kept : [...kept, [name, state === "on"] as const],
    );
    const other = kind === "mcpServers" ? "skills" : "mcpServers";
    const next: ThreadToolOverrides = {
      ...(Object.keys(switches).length === 0 ? {} : { [kind]: switches }),
      ...(value?.[other] === undefined ? {} : { [other]: value[other] }),
    };
    onChange(toolSwitchCount(next) === 0 ? undefined : next);
  };
  const labels: Record<ToolSwitch, string> = {
    inherit: gt("Follow settings"),
    on: gt("On", { $context: "tool switch" }),
    off: gt("Off", { $context: "tool switch" }),
  };

  return (
    <div className="grid gap-1.5">
      <Label>
        <T>Tools</T>
      </Label>
      <p className="text-xs text-muted-foreground">
        <T>
          Threads started on this preset begin with these MCP servers and skills on or off. A thread
          keeps them if you switch presets later.
        </T>
      </p>
      <ul className="grid max-h-56 gap-1 overflow-y-auto">
        {rows.map((row) => {
          const own = value?.[row.kind]?.[row.name];
          const state: ToolSwitch = own === undefined ? "inherit" : own ? "on" : "off";
          return (
            <li key={`${row.kind}:${row.name}`} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm">
                {row.name}
                <span className="ms-1.5 text-xs text-muted-foreground">
                  {row.kind === "mcpServers"
                    ? gt("MCP server")
                    : gt("Skill", { $context: "agent skill" })}
                </span>
              </span>
              <Select
                value={state}
                onValueChange={(next) => {
                  if (next !== null) set(row.kind, row.name, next as ToolSwitch);
                }}
              >
                <SelectTrigger
                  size="sm"
                  className="w-auto"
                  aria-label={gt("{name} in threads on this preset", { name: row.name })}
                >
                  <SelectValue>
                    {state === "inherit"
                      ? row.settingsEnabled
                        ? gt("Follow settings (on)")
                        : gt("Follow settings (off)")
                      : labels[state]}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {(["inherit", "on", "off"] as const).map((option) => (
                    <SelectItem key={option} value={option}>
                      {labels[option]}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
