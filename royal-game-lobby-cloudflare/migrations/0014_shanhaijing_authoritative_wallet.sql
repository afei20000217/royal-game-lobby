-- Persist server-authoritative Shanhaijing feature state and idempotent rounds.
-- The existing game_wallet_transactions ledger remains the single shared wallet.
CREATE TABLE IF NOT EXISTS shanhaijing_game_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shanhaijing_game_rounds (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('spin', 'buy')),
  bet REAL NOT NULL,
  charged REAL NOT NULL,
  payout REAL NOT NULL,
  response_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, request_id)
);
CREATE INDEX IF NOT EXISTS shanhaijing_game_rounds_created
  ON shanhaijing_game_rounds(user_id, created_at);
CREATE TABLE IF NOT EXISTS shanhaijing_spin_locks (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
