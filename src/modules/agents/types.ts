/**
 * What the agents module sends to the notes panel. Shared by the PC and the browser, so it
 * holds nothing that needs Node.
 */

export type AgentType = "claude-code" | "custom";

export const agentTypeLabels: Record<AgentType, string> = { "claude-code": "Claude Code", custom: "Custom" };

export type AgentInfo = {
  name: string;
  type: AgentType;
  /** Custom agents: the command that starts it. */
  command?: string;
};

/**
 * Queued: waiting for a free session (setting `agents.maxRunning`). Asking: the session posted
 * its findings and plan in the note and ended its turn; it resumes when you reply (v1.1 step 4).
 * Waiting: Claude Code itself is blocked, such as on a permission prompt.
 */
export type RunState = "queued" | "working" | "waiting" | "asking" | "finished" | "failed" | "stopped";

export const runStateLabels: Record<RunState, string> = {
  queued: "Queued",
  working: "Working",
  waiting: "Waiting for you",
  asking: "Needs you",
  finished: "Finished",
  failed: "Failed",
  stopped: "Stopped",
};

export type RunInfo = {
  id: number;
  /** The app's abbreviation. */
  app: string;
  agent: string;
  agentType: AgentType;
  notes: string[];
  state: RunState;
  /** Last activity, or why it stopped. */
  detail?: string;
  startedAt: string;
  endedAt?: string;
  canStop: boolean;
  /** Claude Code sessions can be opened: `claude attach` while alive, the Claude app once ended. */
  canOpen: boolean;
};

export type AgentsData = {
  agents: AgentInfo[];
  /** The agent Send uses first: for the whole PC under "", and per app abbreviation. */
  defaults: Record<string, string | undefined>;
  runs: RunInfo[];
};

/** One thing Reviewist checked before an agent can work. `ok` is undefined when it couldn't tell. */
export type Check = { ok: boolean | undefined; text: string; fix?: string };
