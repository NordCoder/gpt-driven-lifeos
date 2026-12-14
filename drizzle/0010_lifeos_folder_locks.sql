CREATE TABLE lifeos_folder_locks (
  scope TEXT NOT NULL,
  path TEXT NOT NULL,
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL,
  session_hash TEXT,
  retry_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(scope, path)
);
