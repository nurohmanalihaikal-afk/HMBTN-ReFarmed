-- Exactly one first-registered account is the permanent game owner.
BEGIN;
CREATE TABLE IF NOT EXISTS game_owner (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  account_id UUID NOT NULL UNIQUE REFERENCES accounts(account_id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMIT;
