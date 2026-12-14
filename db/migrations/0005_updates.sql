-- Release updates (step 7, decision 0013). One row: what the last check found, the version
-- the owner chose to skip, and the last version Update installed.
CREATE TABLE updates (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  checked_at TEXT,          -- the last check for a published release
  latest_version TEXT,      -- the newest release found, such as 1.1.0
  latest_notes TEXT,        -- what changed, as the release says (shown as plain text)
  latest_url TEXT,          -- the release's package to install
  latest_page TEXT,         -- the release's page on GitHub
  skipped_version TEXT,     -- Skip hides this version, and only this one
  installed_version TEXT,   -- the last version Update installed
  result TEXT               -- how the last Update went, in words
);
INSERT INTO updates (id) VALUES (1);
