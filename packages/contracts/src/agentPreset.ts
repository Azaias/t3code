import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { ThreadToolOverrides } from "./agentTools.ts";
import { TrimmedNonEmptyString, TrimmedString } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";
import { RuntimeMode } from "./providerPolicy.ts";

export const AgentPresetId = TrimmedNonEmptyString.pipe(Schema.brand("AgentPresetId"));
export type AgentPresetId = typeof AgentPresetId.Type;

export const AgentInstructionsMode = Schema.Literals(["append", "replace"]);
export type AgentInstructionsMode = typeof AgentInstructionsMode.Type;

export const AgentPresetInstructionsMode = Schema.Literals(["none", "append", "replace"]);
export type AgentPresetInstructionsMode = typeof AgentPresetInstructionsMode.Type;

export const AgentPresetInstructionsSource = Schema.Literals(["text", "file"]);
export type AgentPresetInstructionsSource = typeof AgentPresetInstructionsSource.Type;

/**
 * A named bundle picked when starting a thread. Text and file are both kept so switching the
 * source in the editor does not lose the other; `instructionsSource` says which one applies.
 */
export const AgentPreset = Schema.Struct({
  name: TrimmedNonEmptyString,
  icon: Schema.optional(TrimmedString),
  modelSelection: ModelSelection,
  runtimeMode: Schema.optional(RuntimeMode),
  instructionsMode: AgentPresetInstructionsMode.pipe(
    Schema.withDecodingDefault(Effect.succeed("none" as const)),
  ),
  instructionsSource: AgentPresetInstructionsSource.pipe(
    Schema.withDecodingDefault(Effect.succeed("text" as const)),
  ),
  instructionsText: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed(""))),
  /** Read when a session starts. Relative paths resolve against the thread's folder; `~` is home. */
  instructionsFile: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed(""))),
  /** Claude Code output style name, such as "Explanatory" or one from `~/.claude/output-styles`. */
  outputStyle: Schema.optional(TrimmedNonEmptyString),
  /** MCP server and skill switches a thread created on this preset starts with. */
  toolOverrides: Schema.optional(ThreadToolOverrides),
});
export type AgentPreset = typeof AgentPreset.Type;

/** Instructions resolved from a preset when a provider session opens. */
export const AgentInstructions = Schema.Struct({
  mode: AgentInstructionsMode,
  text: Schema.String,
});
export type AgentInstructions = typeof AgentInstructions.Type;

/** What a provider can do with preset instructions. Absent on a provider means none of these. */
export const AgentInstructionCapabilities = Schema.Struct({
  append: Schema.Boolean,
  replace: Schema.Boolean,
  outputStyle: Schema.Boolean,
});
export type AgentInstructionCapabilities = typeof AgentInstructionCapabilities.Type;

// Keyed by driver kind so clients can gate the preset editor before any session exists.
const AGENT_INSTRUCTION_CAPABILITIES_BY_DRIVER: Readonly<
  Record<string, AgentInstructionCapabilities>
> = {
  claudeAgent: { append: true, replace: true, outputStyle: true },
  pi: { append: true, replace: true, outputStyle: false },
  // Append reaches the model only on runtimes that advertise it in their initialize response.
  antigravity: { append: true, replace: false, outputStyle: false },
};

export const agentInstructionCapabilitiesForDriver = (
  driver: string,
): AgentInstructionCapabilities =>
  AGENT_INSTRUCTION_CAPABILITIES_BY_DRIVER[driver] ?? {
    append: false,
    replace: false,
    outputStyle: false,
  };
