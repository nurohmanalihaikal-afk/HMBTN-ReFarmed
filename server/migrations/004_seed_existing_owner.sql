-- If accounts already exist when Owner support is deployed, preserve the
-- first-created account as the permanent Owner. Never replace an existing claim.
BEGIN;
INSERT INTO game_owner (singleton, account_id)
SELECT TRUE, account_id
FROM accounts
ORDER BY created_at ASC, account_id ASC
LIMIT 1
ON CONFLICT (singleton) DO NOTHING;
COMMIT;
