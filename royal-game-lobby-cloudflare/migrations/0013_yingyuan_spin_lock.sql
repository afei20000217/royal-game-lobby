-- Per-player spin lease prevents concurrent requests from consuming the same free-spin state.
CREATE TABLE IF NOT EXISTS yingyuan_spin_locks (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS yingyuan_spin_locks_expiry ON yingyuan_spin_locks(expires_at);
