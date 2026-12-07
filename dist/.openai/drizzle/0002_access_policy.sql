-- One authoritative snapshot; one conditional UPDATE commits policy + revision.
-- v1.1 drafts were not deployed. Do not silently import a previously deployed draft.
CREATE TABLE IF NOT EXISTS telegram_access_state (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  initialized INTEGER NOT NULL CHECK (initialized IN (0,1)),
  document TEXT NOT NULL CHECK (json_valid(document) AND length(document) <= 524288),
  updated_at TEXT NOT NULL
) STRICT;
--> statement-breakpoint
INSERT OR IGNORE INTO telegram_access_state(singleton,revision,initialized,document,updated_at)
 VALUES(1,1,0,'{"mode":"allowlist","enabled":false,"account_id":null,"categories":{},"permissions":{}}',datetime('now'));
