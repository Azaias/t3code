import type { AgentInstructions, AgentPreset } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import { expandHomePath } from "../os-jank.ts";
import {
  RuntimePolicyPresetFileError,
  RuntimePolicyResolveError,
  RuntimePolicyV2,
} from "../orchestration-v2/RuntimePolicy.ts";
import * as ServerSettingsService from "../serverSettings.ts";
import { presetById } from "@t3tools/shared/agentPresets";

export const resolvePresetInstructions = Effect.fn("PresetRuntimePolicy.resolveInstructions")(
  function* (preset: AgentPreset, cwd: string | null) {
    if (preset.instructionsMode === "none") return undefined;
    const mode = preset.instructionsMode;
    if (preset.instructionsSource === "text") {
      const text = preset.instructionsText.trim();
      return text.length === 0 ? undefined : ({ mode, text } satisfies AgentInstructions);
    }
    const file = preset.instructionsFile.trim();
    if (file.length === 0) {
      return yield* new RuntimePolicyPresetFileError({ presetName: preset.name, path: "" });
    }
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const filePath = path.resolve(cwd ?? ".", yield* expandHomePath(file));
    const text = yield* fileSystem
      .readFileString(filePath)
      .pipe(
        Effect.mapError(
          (cause) =>
            new RuntimePolicyPresetFileError({ presetName: preset.name, path: filePath, cause }),
        ),
      );
    return { mode, text: text.replace(/\r?\n$/, "") } satisfies AgentInstructions;
  },
);

/** Adds the thread's preset instructions and output style to the policy below it. */
export const layer: Layer.Layer<
  RuntimePolicyV2,
  never,
  RuntimePolicyV2 | ServerSettingsService.ServerSettingsService | FileSystem.FileSystem | Path.Path
> = Layer.effect(
  RuntimePolicyV2,
  Effect.gen(function* () {
    const base = yield* RuntimePolicyV2;
    const serverSettings = yield* ServerSettingsService.ServerSettingsService;
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return RuntimePolicyV2.of({
      resolve: Effect.fn("RuntimePolicyV2.resolveWithPreset")(function* (input) {
        const policy = yield* base.resolve(input);
        const presetId = input.thread.presetId;
        if (presetId === undefined) return policy;
        const settings = yield* serverSettings.getSettings.pipe(
          Effect.mapError(
            (cause) =>
              new RuntimePolicyResolveError({
                projectId: input.thread.projectId,
                providerInstanceId: input.modelSelection.instanceId,
                cause,
              }),
          ),
        );
        const preset = presetById(settings, presetId);
        if (preset === undefined) {
          yield* Effect.logWarning("The thread's preset no longer exists; starting without it.", {
            threadId: input.thread.id,
            presetId,
          });
          return policy;
        }
        const instructions = yield* resolvePresetInstructions(preset, policy.cwd).pipe(
          Effect.provideService(FileSystem.FileSystem, fileSystem),
          Effect.provideService(Path.Path, path),
        );
        return ProviderAdapter.ProviderAdapterV2RuntimePolicy.make({
          ...policy,
          ...(instructions === undefined ? {} : { instructions }),
          ...(preset.outputStyle === undefined ? {} : { outputStyle: preset.outputStyle }),
        });
      }),
    });
  }),
);
