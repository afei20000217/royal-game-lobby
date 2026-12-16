-- Authoritative wallet ledger for server-calculated game rounds.
-- Keep user_id TEXT to match users.id (migration 0001).
CREATE TABLE IF NOT EXISTS game_wallet_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  game TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('debit', 'payout')),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 1000000000000),
  balance_after INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, request_id)
);

CREATE INDEX IF NOT EXISTS game_wallet_transactions_user_time
  ON game_wallet_transactions(user_id, created_at DESC);

-- Reject an unaffordable debit before recording it. The insert and wallet
-- update run in the same SQLite statement/transaction.
CREATE TRIGGER IF NOT EXISTS game_wallet_transactions_check_debit
BEFORE INSERT ON game_wallet_transactions
WHEN NEW.kind = 'debit'
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM users
      WHERE id = NEW.user_id AND fly_coins >= NEW.amount
    )
    THEN RAISE(ABORT, 'INSUFFICIENT_FLY_COINS')
  END;
END;

CREATE TRIGGER IF NOT EXISTS game_wallet_transactions_apply
AFTER INSERT ON game_wallet_transactions
BEGIN
  UPDATE users
  SET fly_coins = CASE
    WHEN NEW.kind = 'debit' THEN fly_coins - NEW.amount
    ELSE fly_coins + NEW.amount
  END
  WHERE id = NEW.user_id;

  UPDATE game_wallet_transactions
  SET balance_after = (
    SELECT fly_coins FROM users WHERE id = NEW.user_id
  )
  WHERE id = NEW.id;
END;
