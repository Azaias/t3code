import { assert, describe, it } from "@effect/vitest";
import {
  type AgentPreset,
  AgentPresetId,
  DEFAULT_SERVER_SETTINGS,
  ProjectId,
  ProviderInstanceId,
} from "@t3tools/contracts";

import { newThreadDefaults, presetThreadToolOverrides, sortedPresets } from "./agentPresets.ts";

const PROJECT_ID = ProjectId.make("project-1");
const REVIEWER = AgentPresetId.make("reviewer");
const AUTHOR = AgentPresetId.make("author");
const HAIKU = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "haiku" };

const preset = (name: string, overrides: Partial<AgentPreset> = {}): AgentPreset => ({
  name,
  modelSelection: HAIKU,
  instructionsMode: "none",
  instructionsSource: "text",
  instructionsText: "",
  instructionsFile: "",
  ...overrides,
});

describe("agent presets", () => {
  it("lists presets by name", () => {
    const settings = {
      ...DEFAULT_SERVER_SETTINGS,
      agentPresets: { [REVIEWER]: preset("Reviewer"), [AUTHOR]: preset("Author") },
    };
    assert.deepEqual(
      sortedPresets(settings).map(([id]) => id),
      [AUTHOR, REVIEWER],
    );
  });

  it("starts new threads on the default preset's model and permissions", () => {
    const settings = {
      ...DEFAULT_SERVER_SETTINGS,
      agentPresets: { [REVIEWER]: preset("Reviewer", { runtimeMode: "full-access" }) },
      defaultPresetId: REVIEWER,
    };
    assert.deepEqual(newThreadDefaults(settings, PROJECT_ID), {
      modelSelection: HAIKU,
      runtimeMode: "full-access",
    });
  });

  it("falls back to the project's defaults without a default preset", () => {
    const defaults = newThreadDefaults(DEFAULT_SERVER_SETTINGS, PROJECT_ID);
    assert.deepEqual(defaults, {
      modelSelection: DEFAULT_SERVER_SETTINGS.defaultModelSelection,
      runtimeMode: DEFAULT_SERVER_SETTINGS.defaultRuntimeMode,
    });
  });

  it("keeps the project's permissions when the preset leaves them unset", () => {
    const settings = {
      ...DEFAULT_SERVER_SETTINGS,
      agentPresets: { [REVIEWER]: preset("Reviewer") },
      defaultPresetId: REVIEWER,
    };
    assert.equal(
      newThreadDefaults(settings, PROJECT_ID).runtimeMode,
      DEFAULT_SERVER_SETTINGS.defaultRuntimeMode,
    );
  });
});

describe("presetThreadToolOverrides", () => {
  it("starts a thread on the preset's switches, under the thread's own", () => {
    const merged = presetThreadToolOverrides(
      { toolOverrides: { mcpServers: { github: false, linear: true }, skills: { pdf: false } } },
      { mcpServers: { github: true } },
    );
    assert.deepEqual(merged, {
      mcpServers: { github: true, linear: true },
      skills: { pdf: false },
    });
  });

  it("leaves the thread's switches alone without a preset or preset switches", () => {
    const own = { skills: { pdf: true } };
    assert.strictEqual(presetThreadToolOverrides(undefined, own), own);
    assert.strictEqual(presetThreadToolOverrides({}, own), own);
  });
});
