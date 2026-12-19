-- Account-persistent cosmetic ownership and equipped appearance.
BEGIN;
CREATE TABLE player_cosmetics (
  player_id UUID PRIMARY KEY REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  owned_outfits INTEGER[] NOT NULL DEFAULT ARRAY[0]::INTEGER[],
  owned_hats TEXT[] NOT NULL DEFAULT ARRAY['none']::TEXT[],
  equipped_outfit INTEGER NOT NULL DEFAULT 0,
  equipped_hat TEXT NOT NULL DEFAULT 'none',
  revision BIGINT NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (equipped_outfit = ANY(owned_outfits)),
  CHECK (equipped_hat = ANY(owned_hats))
);
INSERT INTO player_cosmetics (player_id)
SELECT player_id FROM player_profiles
ON CONFLICT (player_id) DO NOTHING;
COMMIT;
