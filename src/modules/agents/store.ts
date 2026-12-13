/** Agents the owner set up, and the default agent for the PC or an app. */
import type { Database } from "../../core/db/index.ts";
import { getSetting, setSetting } from "../settings/index.ts";
import type { AgentInfo, AgentType } from "./types.ts";

export class AgentError extends Error {}

export type Agent = AgentInfo & { id: number };

type Row = { id: number; name: string; type: AgentType; command: string | null };
const toAgent = (r: Row): Agent => ({ id: r.id, name: r.name, type: r.type, ...(r.command ? { command: r.command } : {}) });

export function listAgents(db: Database): Agent[] {
  return (db.prepare("SELECT id, name, type, command FROM agents ORDER BY id").all() as Row[]).map(toAgent);
}

export function findAgent(db: Database, name: string): Agent | undefined {
  const row = db.prepare("SELECT id, name, type, command FROM agents WHERE name = ?").get(name.trim()) as Row | undefined;
  return row && toAgent(row);
}

const agentTypes: readonly AgentType[] = ["claude-code", "custom"];

/** Checks a new agent's fields; returns them tidied, or throws with a reason. */
export function checkAgent(input: { name?: unknown; type?: unknown; command?: unknown }): AgentInfo {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) throw new AgentError("An agent needs a name, such as Claude.");
  if (name.length > 40 || /["\p{Cc}]/u.test(name)) throw new AgentError("A name is at most 40 characters on one line, without quotes.");
  const type = input.type;
  if (typeof type !== "string" || !agentTypes.includes(type as AgentType)) throw new AgentError("The type is claude-code or custom.");
  if (type === "custom") {
    const command = typeof input.command === "string" ? input.command.trim() : "";
    if (!command) throw new AgentError("A custom agent needs the command that starts it.");
    if (command.length > 1000 || /[\r\n]/.test(command)) throw new AgentError("The command is one line of at most 1000 characters.");
    return { name, type, command };
  }
  return { name, type: type as AgentType };
}

export function addAgent(db: Database, input: { name?: unknown; type?: unknown; command?: unknown }): Agent {
  const a = checkAgent(input);
  if (findAgent(db, a.name)) throw new AgentError(`There's already an agent called ${a.name}.`);
  db.prepare("INSERT INTO agents (name, type, command, created_at) VALUES (?, ?, ?, ?)").run(a.name, a.type, a.command ?? null, new Date().toISOString());
  return findAgent(db, a.name) as Agent;
}

export function removeAgent(db: Database, name: string): void {
  const a = findAgent(db, name);
  if (!a) throw new AgentError(`There's no agent called ${name}.`);
  db.prepare("DELETE FROM agents WHERE id = ?").run(a.id);
}

/** The agent Send uses first: the app's default, then the PC's, then the first one added. */
export function defaultAgent(db: Database, appId?: number): Agent | undefined {
  const named = String(getSetting(db, "agents.default", appId));
  return (named ? findAgent(db, named) : undefined) ?? listAgents(db)[0];
}

export function setDefaultAgent(db: Database, name: string, appId?: number): Agent {
  const a = findAgent(db, name);
  if (!a) throw new AgentError(`There's no agent called ${name}.`);
  setSetting(db, "agents.default", a.name, { appId });
  return a;
}
