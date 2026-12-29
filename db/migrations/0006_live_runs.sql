-- v1.1 step 5: a session can work on a live app's report, kept in the live app's store, not in
-- the project. A report's run records here what a note's run reads from the note: whether its
-- last reply asks the developer something, and whether it's done (Ready to check).
ALTER TABLE agent_runs ADD COLUMN asks INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agent_runs ADD COLUMN done INTEGER NOT NULL DEFAULT 0;
