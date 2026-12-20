-- One-time email verification codes for account password recovery.
BEGIN;
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_id BIGSERIAL PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  code_hash BYTEA NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS password_reset_tokens_account_created_idx
  ON password_reset_tokens (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS password_reset_tokens_expiry_idx
  ON password_reset_tokens (expires_at) WHERE used_at IS NULL;
COMMIT;
