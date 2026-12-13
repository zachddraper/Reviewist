-- Agents the owner set up (step 5). The default agent for the PC or an app is the setting
-- agents.default; with none set, the first agent added.
CREATE TABLE agents (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE, -- shown on the button: "Send to <name>"
  type TEXT NOT NULL CHECK (type IN ('claude-code', 'custom')),
  command TEXT,                             -- custom: the command to run; claude-code: unused
  created_at TEXT NOT NULL
);

-- Each time notes were sent to an agent. The agent's name and type are copied, so the list
-- still reads right after an agent is removed.
CREATE TABLE agent_runs (
  id INTEGER PRIMARY KEY,
  app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
  agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
  agent_name TEXT NOT NULL,
  agent_type TEXT NOT NULL,
  notes TEXT NOT NULL,       -- JSON array of note IDs
  session TEXT,              -- claude-code: the background session's name, which claude accepts as its id
  pid INTEGER,               -- custom: the process Reviewist started
  worktree TEXT,             -- the worktree's folder, when known
  run_dir TEXT NOT NULL,     -- prompt and log, under Reviewist's home
  state TEXT NOT NULL,       -- working, waiting, finished, failed, stopped
  detail TEXT,               -- last activity, or why it failed
  started_at TEXT NOT NULL,
  ended_at TEXT
);
CREATE INDEX agent_runs_app ON agent_runs (app_id, started_at);
