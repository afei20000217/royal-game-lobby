-- Friend requests and accepted friendships are stored as one canonical row per player pair.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS player_friendships (
  id TEXT PRIMARY KEY NOT NULL,
  user_low TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (user_low < user_high),
  CHECK (requester_id = user_low OR requester_id = user_high),
  UNIQUE (user_low, user_high)
);

CREATE INDEX IF NOT EXISTS idx_player_friendships_low_status
  ON player_friendships(user_low, status, updated_at);

CREATE INDEX IF NOT EXISTS idx_player_friendships_high_status
  ON player_friendships(user_high, status, updated_at);
