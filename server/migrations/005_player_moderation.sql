-- Durable player reports and permanent account sanctions.
BEGIN;

ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_status_check;
ALTER TABLE accounts ADD CONSTRAINT accounts_status_check
  CHECK (status IN ('active', 'locked', 'closed', 'banned'));

CREATE TABLE moderation_reports (
  report_id UUID PRIMARY KEY,
  reporter_player_id UUID NOT NULL REFERENCES player_profiles(player_id) ON DELETE RESTRICT,
  target_player_id UUID NOT NULL REFERENCES player_profiles(player_id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 40),
  details TEXT NOT NULL DEFAULT '' CHECK (length(details) <= 1000),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'confirmed', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by_account_id UUID REFERENCES accounts(account_id) ON DELETE RESTRICT,
  CHECK (reporter_player_id <> target_player_id),
  CHECK ((status = 'open' AND reviewed_at IS NULL AND reviewed_by_account_id IS NULL)
      OR (status <> 'open' AND reviewed_at IS NOT NULL AND reviewed_by_account_id IS NOT NULL))
);
CREATE INDEX moderation_reports_open_idx
  ON moderation_reports(created_at ASC) WHERE status = 'open';
CREATE INDEX moderation_reports_target_idx
  ON moderation_reports(target_player_id, created_at DESC);

COMMIT;
