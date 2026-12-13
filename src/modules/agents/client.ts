/** The agents module in the browser: its parts of the full inbox page, and shared types. */
export { ago, CopyPromptButton, RunCard, RunsTable, SendButton, SetupDialog } from "./client/ui.tsx";
export type { AgentActions } from "./client/ui.tsx";
export { agentTypeLabels, runStateLabels } from "./types.ts";
export type { AgentInfo, AgentsData, AgentType, Check, RunInfo, RunState } from "./types.ts";
