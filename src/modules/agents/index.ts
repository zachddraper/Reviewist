/**
 * Public API of the agents module: agents set up on the PC, sending notes to one, following
 * its session, Copy prompt, the guide for agents and the README it keeps in each project's reviewist/ folder. Its inbox API answers on the PC only.
 * Browser code reads its types from `client.ts`.
 */
export { claudeChecks, newestTranscript, nextTurnName, parseSessions, resumeTarget, stateFrom, stopClaude, trustsFolder } from "./claude-code.ts";
export { agentGuide, projectReadme, readmeMarker, writeProjectReadme } from "./guide.ts";
export { buildLivePrompt, buildPrompt, liveResumePrompt, resumePrompt, reviewistCommand } from "./prompt.ts";
export { getRun, liveIdOf, liveRef, listRuns } from "./runs.ts";
export type { Run } from "./runs.ts";
export { agentsData, answerNote, answerReport, markReport, promptForReports, reportsAsking, sendReports, checksFor, chooseNotes, maxNotesPerSend, followQueue, openRun, promptFor, refreshRuns, startQueued, runInfo, runLog, sendNotes, stopRun } from "./service.ts";
export { addAgent, AgentError, defaultAgent, findAgent, listAgents, removeAgent, setDefaultAgent } from "./store.ts";
export type { Agent } from "./store.ts";
export { agentTypeLabels, runStateLabels } from "./types.ts";
export type { AgentInfo, AgentsData, AgentType, Check, RunInfo, RunState } from "./types.ts";
