-- The permanent game Owner is the explicitly designated account, not whichever
-- account happened to register first. Fail loudly if the account is not present:
-- silently retaining another Owner would leave the deployment misconfigured.
BEGIN;

DO $$
DECLARE
  designated_owner_id UUID;
BEGIN
  SELECT account_id
    INTO designated_owner_id
    FROM accounts
   WHERE lower(username) = 'omanastri'
   LIMIT 1;

  IF designated_owner_id IS NULL THEN
    RAISE EXCEPTION 'Designated Owner account "omanastri" does not exist';
  END IF;

  INSERT INTO game_owner (singleton, account_id)
  VALUES (TRUE, designated_owner_id)
  ON CONFLICT (singleton)
  DO UPDATE SET
    account_id = EXCLUDED.account_id,
    assigned_at = now();
END
$$;

COMMIT;
