"use strict";

/**
 * PostgreSQL persistence boundary for the MMO domain.
 *
 * The caller owns the pg Pool lifecycle and must pass a trusted, TLS-configured
 * pool. This module deliberately has no driver dependency so unit tests can use
 * a query-compatible fake; production wiring must use the official pg driver.
 */
function createPostgresStore(pool) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required");
  }

  async function transaction(work) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { /* preserve original error */ }
      throw error;
    } finally {
      client.release();
    }
  }

  return Object.freeze({
    async createAccount({ accountId, playerId, farmId, username, email = null,
      passwordHash, displayName }) {
      for (const [key, value] of Object.entries({
        accountId, playerId, farmId, username, passwordHash, displayName
      })) {
        if (typeof value !== "string" || !value.trim()) {
          throw new TypeError(key + " is required");
        }
      }
      return transaction(async (client) => {
        const account = await client.query(
          `INSERT INTO accounts (account_id, username, email, password_hash)
           VALUES ($1, $2, $3, $4)
           RETURNING account_id, username, email, status, created_at`,
          [accountId, username, email, passwordHash]
        );
        await client.query(
          `INSERT INTO player_profiles (player_id, account_id, display_name)
           VALUES ($1, $2, $3)`,
          [playerId, accountId, displayName]
        );
        await client.query(
          "INSERT INTO private_farms (farm_id, owner_player_id) VALUES ($1, $2)",
          [farmId, playerId]
        );
        await client.query(
          "INSERT INTO player_wallets (player_id, balance) VALUES ($1, 0)",
          [playerId]
        );
        return { ...account.rows[0], player_id: playerId, display_name: displayName };
      });
    },

    async findAccountByLogin(login) {
      if (typeof login !== "string" || !login.trim()) return null;
      const result = await pool.query(
        `SELECT a.account_id, a.username, a.email, a.password_hash, a.status,
                p.player_id, p.display_name
         FROM accounts a
         JOIN player_profiles p ON p.account_id = a.account_id
         WHERE lower(a.username) = lower($1)
            OR lower(a.email) = lower($1)
         LIMIT 1`,
        [login.trim()]
      );
      return result.rows[0] || null;
    },

    async insertSession({ sessionId, accountId, playerId, tokenHash, expiresAt }) {
      const result = await pool.query(
        `INSERT INTO player_sessions
           (session_id, account_id, player_id, token_hash, expires_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING session_id, account_id, player_id, expires_at`,
        [sessionId, accountId, playerId, tokenHash, expiresAt]
      );
      return result.rows[0];
    },

    async resolveSession(tokenHash) {
      const result = await pool.query(
        `SELECT s.session_id, s.account_id, s.player_id, s.expires_at,
                p.display_name
         FROM player_sessions s
         JOIN player_profiles p
           ON p.player_id = s.player_id AND p.account_id = s.account_id
         JOIN accounts a ON a.account_id = s.account_id
         WHERE s.token_hash = $1
           AND s.revoked_at IS NULL
           AND s.expires_at > now()
           AND a.status = 'active'
         LIMIT 1`,
        [tokenHash]
      );
      if (!result.rows[0]) return null;
      await pool.query(
        "UPDATE player_sessions SET last_seen_at = now() WHERE session_id = $1",
        [result.rows[0].session_id]
      );
      return result.rows[0];
    },

    async revokeSession(tokenHash) {
      const result = await pool.query(
        `UPDATE player_sessions SET revoked_at = now()
         WHERE token_hash = $1 AND revoked_at IS NULL
         RETURNING session_id`,
        [tokenHash]
      );
      return result.rowCount === 1;
    },

    async loadPrivateFarm(ownerPlayerId) {
      const result = await pool.query(
        `SELECT farm_id, owner_player_id, farm_state, revision, updated_at
         FROM private_farms WHERE owner_player_id = $1`,
        [ownerPlayerId]
      );
      return result.rows[0] || null;
    },

    async savePrivateFarm(ownerPlayerId, expectedRevision, farmState) {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        throw new TypeError("expectedRevision must be a non-negative safe integer");
      }
      if (!farmState || typeof farmState !== "object" || Array.isArray(farmState)) {
        throw new TypeError("farmState must be a JSON object");
      }
      const result = await pool.query(
        `UPDATE private_farms
         SET farm_state = $3::jsonb, revision = revision + 1, updated_at = now()
         WHERE owner_player_id = $1 AND revision = $2
         RETURNING farm_id, owner_player_id, farm_state, revision, updated_at`,
        [ownerPlayerId, expectedRevision, JSON.stringify(farmState)]
      );
      if (!result.rows[0]) {
        const error = new Error("Private farm revision conflict or farm not found");
        error.code = "FARM_REVISION_CONFLICT";
        throw error;
      }
      return result.rows[0];
    },

    async getWorldClock(worldId) {
      const result = await pool.query(
        "SELECT world_id, calendar_state, revision, updated_at FROM world_clocks WHERE world_id = $1",
        [worldId]
      );
      return result.rows[0] || null;
    }
  });
}

module.exports = { createPostgresStore };
