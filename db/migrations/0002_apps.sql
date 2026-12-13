-- Projects connected by `reviewist connect`.
CREATE TABLE apps (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  abbreviation TEXT NOT NULL UNIQUE,
  project_dir TEXT NOT NULL UNIQUE, -- the main checkout, never a worktree
  framework TEXT NOT NULL,          -- detected profile: nextjs, react or other
  framework_version TEXT,
  dev_command TEXT NOT NULL,        -- the dev command before Reviewist wrapped it
  connected_at TEXT NOT NULL
);
