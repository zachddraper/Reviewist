-- The port the app's address used the last time `reviewist dev` ran it, so the inbox can open
-- its pages for Show me. Empty until the app has run once since this migration.
ALTER TABLE apps ADD COLUMN port INTEGER;
