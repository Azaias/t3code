import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import {
  type AgentPreset,
  AgentPresetId,
  DEFAULT_SERVER_SETTINGS,
  type OrchestrationV2AppThread,
  ProjectId,
  ProviderInstanceId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { resolvePresetInstructions } from "./PresetRuntimePolicy.ts";
import { defaultPresetIdForProject } from "@t3tools/shared/agentPresets";
import { withThreadPreset } from "./threadPreset.ts";

const PROJECT_ID = ProjectId.make("project-1");
const REVIEWER = AgentPresetId.make("reviewer");

const preset = (overrides: Partial<AgentPreset> = {}): AgentPreset => ({
  name: "Reviewer",
  modelSelection: { instanceId: ProviderInstanceId.make("claudeAgent"), model: "haiku" },
  instructionsMode: "append",
  instructionsSource: "text",
  instructionsText: "",
  instructionsFile: "",
  ...overrides,
});

describe("resolvePresetInstructions", () => {
  it.effect("returns trimmed inline text with the preset's mode", () =>
    Effect.gen(function* () {
      const resolved = yield* resolvePresetInstructions(
        preset({ instructionsMode: "replace", instructionsText: "  Be terse.\n" }),
        "/workspace",
      );
      assert.deepEqual(resolved, { mode: "replace", text: "Be terse." });
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect("sends nothing when the mode is none or the text is blank", () =>
    Effect.gen(function* () {
      assert.isUndefined(
        yield* resolvePresetInstructions(
          preset({ instructionsMode: "none", instructionsText: "Ignored." }),
          "/workspace",
        ),
      );
      assert.isUndefined(yield* resolvePresetInstructions(preset(), "/workspace"));
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect("reads a file relative to the thread's folder", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fileSystem.makeTempDirectoryScoped();
        yield* fileSystem.writeFileString(path.join(dir, "AGENT.md"), "From the file.\n");
        const resolved = yield* resolvePresetInstructions(
          preset({ instructionsSource: "file", instructionsFile: "AGENT.md" }),
          dir,
        );
        assert.deepEqual(resolved, { mode: "append", text: "From the file." });
      }),
    ).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect("fails naming the path when the file is missing", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fileSystem.makeTempDirectoryScoped();
        const error = yield* resolvePresetInstructions(
          preset({ instructionsSource: "file", instructionsFile: "missing.md" }),
          dir,
        ).pipe(Effect.flip);
        assert.equal(error._tag, "RuntimePolicyPresetFileError");
        assert.include(error.message, path.join(dir, "missing.md"));
      }),
    ).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect("fails when the file source has no path", () =>
    Effect.gen(function* () {
      const error = yield* resolvePresetInstructions(
        preset({ instructionsSource: "file" }),
        "/workspace",
      ).pipe(Effect.flip);
      assert.include(error.message, "no file is set");
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});

describe("thread presets", () => {
  it("uses the project's default preset only while it exists", () => {
    const settings = {
      ...DEFAULT_SERVER_SETTINGS,
      agentPresets: { [REVIEWER]: preset() },
      defaultPresetId: REVIEWER,
    };
    assert.equal(defaultPresetIdForProject(settings, PROJECT_ID), REVIEWER);
    assert.isUndefined(defaultPresetIdForProject({ ...settings, agentPresets: {} }, PROJECT_ID));
    assert.isUndefined(
      defaultPresetIdForProject(
        {
          ...settings,
          projectSettingsOverrides: { [PROJECT_ID]: { defaultPresetId: null } },
        },
        PROJECT_ID,
      ),
    );
  });

  it("keeps the preset when absent and clears it on null", () => {
    const thread = { presetId: REVIEWER } as OrchestrationV2AppThread;
    assert.strictEqual(withThreadPreset(thread, undefined), thread);
    assert.isUndefined(withThreadPreset(thread, null).presetId);
    assert.equal(withThreadPreset({} as OrchestrationV2AppThread, REVIEWER).presetId, REVIEWER);
  });
});
