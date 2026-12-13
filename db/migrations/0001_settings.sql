-- Values of settings that differ from their defaults. Defaults live in the settings module.
-- scope is '' for the whole PC, or 'app:<id>' for one connected app.
CREATE TABLE settings (
  scope TEXT NOT NULL DEFAULT '',
  key TEXT NOT NULL,
  value TEXT NOT NULL, -- JSON
  updated_at TEXT NOT NULL,
  PRIMARY KEY (scope, key)
);
