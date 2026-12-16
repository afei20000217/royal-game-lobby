-- Persist per-player 應援全開 session state and authoritative round results.
CREATE TABLE IF NOT EXISTS yingyuan_game_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS yingyuan_game_rounds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  bet INTEGER NOT NULL CHECK (bet BETWEEN 1 AND 100000),
  charged INTEGER NOT NULL CHECK (charged >= 0),
  payout INTEGER NOT NULL CHECK (payout >= 0),
  response_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, request_id)
);
CREATE INDEX IF NOT EXISTS yingyuan_game_rounds_user_time
  ON yingyuan_game_rounds(user_id, created_at DESC);
