import type { AgentPresetId } from "@t3tools/contracts";
import { create } from "zustand";

interface ComposerPresetState {
  /** Keyed by composer target key. Absent: the project's default preset. Null: no preset. */
  readonly presetByTargetKey: Readonly<Record<string, AgentPresetId | null>>;
  readonly setPreset: (targetKey: string, presetId: AgentPresetId | null) => void;
}

/** A draft thread's preset choice, held until its first send creates the thread. */
export const useComposerPresetStore = create<ComposerPresetState>()((set) => ({
  presetByTargetKey: {},
  setPreset: (targetKey, presetId) =>
    set((state) => ({
      presetByTargetKey: { ...state.presetByTargetKey, [targetKey]: presetId },
    })),
}));

/** The `presetId` a draft's first send carries; none lets the server use the project default. */
export const presetForDraftSend = (
  targetKey: string,
): { readonly presetId?: AgentPresetId | null } => {
  const presets = useComposerPresetStore.getState().presetByTargetKey;
  return Object.hasOwn(presets, targetKey) ? { presetId: presets[targetKey] ?? null } : {};
};
