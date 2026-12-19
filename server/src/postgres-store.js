"use strict";

const crypto = require("node:crypto");
const { validateFarmState, emptyFarmState } = require("./farm-domain");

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
          "INSERT INTO private_farms (farm_id, owner_player_id, farm_state) VALUES ($1, $2, $3::jsonb)",
          [farmId, playerId, JSON.stringify(emptyFarmState())]
        );
        await client.query(
          "INSERT INTO player_wallets (player_id, balance) VALUES ($1, 0)",
          [playerId]
        );
        // The unique singleton row serializes concurrent registrations: only one
        // account can ever claim first-registration ownership.
        await client.query(
          "INSERT INTO game_owner (singleton, account_id) VALUES (TRUE, $1) ON CONFLICT (singleton) DO NOTHING",
          [accountId]
        );
        const owner = await client.query(
          "SELECT account_id FROM game_owner WHERE singleton = TRUE"
        );
        return { ...account.rows[0], player_id: playerId, display_name: displayName,
          is_owner: owner.rows[0]?.account_id === accountId };
      });
    },

    async findAccountByLogin(login) {
      if (typeof login !== "string" || !login.trim()) return null;
      const result = await pool.query(
        `SELECT a.account_id, a.username, a.email, a.password_hash, a.status,
                p.player_id, p.display_name,
                EXISTS (SELECT 1 FROM game_owner go WHERE go.account_id = a.account_id) AS is_owner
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
                p.display_name,
                EXISTS (SELECT 1 FROM game_owner go WHERE go.account_id = s.account_id) AS is_owner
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

    async getPlayerCosmetics(playerId) {
      await pool.query(
        "INSERT INTO player_cosmetics (player_id) VALUES ($1) ON CONFLICT (player_id) DO NOTHING",
        [playerId]
      );
      const result = await pool.query(
        `SELECT c.owned_outfits, c.owned_hats, c.equipped_outfit, c.equipped_hat,
                c.revision, c.updated_at, w.balance
         FROM player_cosmetics c
         JOIN player_wallets w ON w.player_id = c.player_id
         WHERE c.player_id = $1`,
        [playerId]
      );
      return result.rows[0] || null;
    },

    async purchasePlayerCosmetic(playerId, kind, itemId, price, idempotencyKey) {
      return transaction(async (client) => {
        const wallet = await client.query(
          "SELECT balance FROM player_wallets WHERE player_id = $1 FOR UPDATE",
          [playerId]
        );
        if (!wallet.rows[0]) {
          const error = new Error("WALLET_NOT_FOUND");
          error.code = "WALLET_NOT_FOUND";
          throw error;
        }
        const balance = Number(wallet.rows[0].balance);
        if (balance < price) {
          const error = new Error("INSUFFICIENT_FUNDS");
          error.code = "INSUFFICIENT_FUNDS";
          throw error;
        }
        await client.query(
          "INSERT INTO player_cosmetics (player_id) VALUES ($1) ON CONFLICT (player_id) DO NOTHING",
          [playerId]
        );
        const column = kind === "outfit" ? "owned_outfits" : "owned_hats";
        const value = kind === "outfit" ? Number(itemId) : String(itemId);
        const exists = await client.query(
          `SELECT 1 FROM player_cosmetics WHERE player_id = $1 AND $2 = ANY(${column})`,
          [playerId, value]
        );
        if (exists.rows[0]) {
          const error = new Error("COSMETIC_ALREADY_OWNED");
          error.code = "COSMETIC_ALREADY_OWNED";
          throw error;
        }
        const next = await client.query(
          `UPDATE player_wallets SET balance = balance - $2,
             revision = revision + 1, updated_at = now()
           WHERE player_id = $1 RETURNING balance`,
          [playerId, price]
        );
        const transactionId = crypto.randomUUID();
        await client.query(
          `INSERT INTO wallet_ledger
           (transaction_id, player_id, delta, balance_after, reason, idempotency_key)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [transactionId, playerId, -price, next.rows[0].balance,
           "cosmetic_purchase:" + kind + ":" + itemId, idempotencyKey]
        );
        const updated = await client.query(
          `UPDATE player_cosmetics
           SET ${column} = array_append(${column}, $2),
               revision = revision + 1, updated_at = now()
           WHERE player_id = $1
           RETURNING owned_outfits, owned_hats, equipped_outfit, equipped_hat, revision, updated_at`,
          [playerId, value]
        );
        return { cosmetics: updated.rows[0], balance: Number(next.rows[0].balance) };
      });
    },

    async equipPlayerCosmetics(playerId, outfit, hat) {
      return transaction(async (client) => {
        await client.query(
          "INSERT INTO player_cosmetics (player_id) VALUES ($1) ON CONFLICT (player_id) DO NOTHING",
          [playerId]
        );
        const result = await client.query(
          `UPDATE player_cosmetics
           SET equipped_outfit = $2, equipped_hat = $3,
               revision = revision + 1, updated_at = now()
           WHERE player_id = $1
             AND $2 = ANY(owned_outfits)
             AND $3 = ANY(owned_hats)
           RETURNING owned_outfits, owned_hats, equipped_outfit, equipped_hat, revision, updated_at`,
          [playerId, outfit, hat]
        );
        if (!result.rows[0]) {
          const error = new Error("COSMETIC_NOT_OWNED");
          error.code = "COSMETIC_NOT_OWNED";
          throw error;
        }
        return result.rows[0];
      });
    },

    async searchPlayers(query, excludePlayerId, limit = 20) {
      if (typeof query !== "string" || query.trim().length < 2) return [];
      const safeLimit = Math.max(1, Math.min(20, Number.isSafeInteger(limit) ? limit : 20));
      const result = await pool.query(
        `SELECT p.player_id, p.display_name
         FROM player_profiles p
         JOIN accounts a ON a.account_id = p.account_id
         WHERE a.status = 'active'
           AND p.player_id <> $2
           AND left(lower(p.display_name), length(lower($1))) = lower($1)
         ORDER BY lower(p.display_name), p.player_id
         LIMIT $3`,
        [query.trim(), excludePlayerId, safeLimit]
      );
      return result.rows;
    },

    async loadPrivateFarm(ownerPlayerId) {
      const result = await pool.query(
        `SELECT farm_id, owner_player_id, farm_state, revision, updated_at
         FROM private_farms WHERE owner_player_id = $1`,
        [ownerPlayerId]
      );
      return result.rows[0] || null;
    },

    async loadFarmForPlayer(farmId, requesterPlayerId) {
      const result = await pool.query(
        `SELECT f.farm_id, f.owner_player_id, f.farm_state, f.revision, f.updated_at,
                CASE WHEN f.owner_player_id = $2 THEN 'owner' ELSE fa.role END AS access_role
         FROM private_farms f
         LEFT JOIN farm_access fa
           ON fa.farm_id = f.farm_id
          AND fa.grantee_player_id = $2
          AND fa.revoked_at IS NULL
          AND (fa.expires_at IS NULL OR fa.expires_at > now())
         WHERE f.farm_id = $1
           AND (f.owner_player_id = $2 OR fa.grantee_player_id = $2)
         LIMIT 1`,
        [farmId, requesterPlayerId]
      );
      return result.rows[0] || null;
    },

    async savePrivateFarm(ownerPlayerId, expectedRevision, farmState) {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        throw new TypeError("expectedRevision must be a non-negative safe integer");
      }
      validateFarmState(farmState);
      const serialized = JSON.stringify(farmState);
      const checksum = crypto.createHash("sha256").update(serialized).digest("hex");
      return transaction(async (client) => {
        const result = await client.query(
          `UPDATE private_farms
           SET farm_state = $3::jsonb, revision = revision + 1, updated_at = now()
           WHERE owner_player_id = $1 AND revision = $2
           RETURNING farm_id, owner_player_id, farm_state, revision, updated_at`,
          [ownerPlayerId, expectedRevision, serialized]
        );
        if (!result.rows[0]) {
          const error = new Error("Private farm revision conflict or farm not found");
          error.code = "FARM_REVISION_CONFLICT";
          throw error;
        }
        const saved = result.rows[0];
        await client.query(
          `INSERT INTO player_save_revisions (player_id, revision, save_data, checksum)
           VALUES ($1, $2, $3::jsonb, $4)`,
          [ownerPlayerId, saved.revision, serialized, checksum]
        );
        return saved;
      });
    },

    async grantFarmAccess(ownerPlayerId, granteePlayerId, role = "visitor", expiresAt = null) {
      if (!["visitor", "editor"].includes(role)) throw new TypeError("Invalid farm access role");
      if (ownerPlayerId === granteePlayerId) throw new TypeError("Owner cannot grant access to self");
      const result = await pool.query(
        `INSERT INTO farm_access (farm_id, grantee_player_id, role, expires_at)
         SELECT farm_id, $2, $3, $4 FROM private_farms WHERE owner_player_id = $1
         ON CONFLICT (farm_id, grantee_player_id)
         DO UPDATE SET role = EXCLUDED.role, expires_at = EXCLUDED.expires_at,
                       revoked_at = NULL, granted_at = now()
         RETURNING farm_id, grantee_player_id, role, expires_at`,
        [ownerPlayerId, granteePlayerId, role, expiresAt]
      );
      if (!result.rows[0]) {
        const error = new Error("Private farm not found");
        error.code = "FARM_NOT_FOUND";
        throw error;
      }
      return result.rows[0];
    },

    async revokeFarmAccess(ownerPlayerId, granteePlayerId) {
      const result = await pool.query(
        `UPDATE farm_access fa SET revoked_at = now()
         FROM private_farms f
         WHERE fa.farm_id = f.farm_id AND f.owner_player_id = $1
           AND fa.grantee_player_id = $2 AND fa.revoked_at IS NULL
         RETURNING fa.farm_id, fa.grantee_player_id`,
        [ownerPlayerId, granteePlayerId]
      );
      return result.rowCount === 1;
    },

    async listFarmAccess(ownerPlayerId) {
      const result = await pool.query(
        `SELECT fa.grantee_player_id, p.display_name, fa.role, fa.granted_at, fa.expires_at
         FROM farm_access fa
         JOIN private_farms f ON f.farm_id = fa.farm_id
         JOIN player_profiles p ON p.player_id = fa.grantee_player_id
         WHERE f.owner_player_id = $1 AND fa.revoked_at IS NULL
           AND (fa.expires_at IS NULL OR fa.expires_at > now())
         ORDER BY fa.granted_at DESC`,
        [ownerPlayerId]
      );
      return result.rows;
    },

    async createPlayerReport(reporterPlayerId, targetPlayerId, reason, details = "") {
      if (typeof reporterPlayerId !== "string" || typeof targetPlayerId !== "string" ||
          reporterPlayerId === targetPlayerId) throw new TypeError("Invalid report target");
      const allowedReasons = new Set(["cheating", "harassment", "exploiting", "impersonation", "spam", "other"]);
      if (!allowedReasons.has(reason)) throw new TypeError("Invalid report reason");
      if (typeof details !== "string" || details.length > 1000) throw new TypeError("Invalid report details");
      const reportId = crypto.randomUUID();
      const result = await pool.query(
        `INSERT INTO moderation_reports
           (report_id, reporter_player_id, target_player_id, reason, details)
         SELECT $1, reporter.player_id, target.player_id, $4, $5
         FROM player_profiles reporter
         JOIN player_profiles target ON target.player_id = $3
         WHERE reporter.player_id = $2
         RETURNING report_id, reporter_player_id, target_player_id, reason, details, status, created_at`,
        [reportId, reporterPlayerId, targetPlayerId, reason, details.trim()]
      );
      if (!result.rows[0]) {
        const error = new Error("REPORT_PLAYER_NOT_FOUND");
        error.code = "REPORT_PLAYER_NOT_FOUND";
        throw error;
      }
      return result.rows[0];
    },

    async listModerationReports(status = "open", limit = 100) {
      if (!["open", "confirmed", "rejected", "all"].includes(status))
        throw new TypeError("Invalid moderation report status");
      const safeLimit = Math.max(1, Math.min(200, Number.isSafeInteger(limit) ? limit : 100));
      const result = await pool.query(
        `SELECT r.report_id, r.reporter_player_id, reporter.display_name AS reporter_name,
                r.target_player_id, target.display_name AS target_name,
                r.reason, r.details, r.status, r.created_at, r.reviewed_at,
                r.reviewed_by_account_id
         FROM moderation_reports r
         JOIN player_profiles reporter ON reporter.player_id = r.reporter_player_id
         JOIN player_profiles target ON target.player_id = r.target_player_id
         WHERE ($1 = 'all' OR r.status = $1)
         ORDER BY CASE WHEN r.status = 'open' THEN 0 ELSE 1 END, r.created_at ASC
         LIMIT $2`,
        [status, safeLimit]
      );
      return result.rows;
    },

    async resolveModerationReport(reportId, decision, ownerAccountId) {
      if (typeof reportId !== "string" || !["confirmed", "rejected"].includes(decision) ||
          typeof ownerAccountId !== "string") throw new TypeError("Invalid moderation decision");
      return transaction(async (client) => {
        const report = await client.query(
          `SELECT report_id, target_player_id FROM moderation_reports
           WHERE report_id = $1 AND status = 'open' FOR UPDATE`,
          [reportId]
        );
        if (!report.rows[0]) {
          const error = new Error("REPORT_NOT_OPEN");
          error.code = "REPORT_NOT_OPEN";
          throw error;
        }
        const targetPlayerId = report.rows[0].target_player_id;
        await client.query(
          `UPDATE moderation_reports
           SET status = $2, reviewed_at = now(), reviewed_by_account_id = $3
           WHERE report_id = $1`,
          [reportId, decision, ownerAccountId]
        );
        let banned = false;
        if (decision === "confirmed") {
          const account = await client.query(
            `UPDATE accounts a SET status = 'banned', updated_at = now()
             FROM player_profiles p
             WHERE p.player_id = $1 AND p.account_id = a.account_id
             RETURNING a.account_id`,
            [targetPlayerId]
          );
          if (!account.rows[0]) throw new Error("TARGET_ACCOUNT_NOT_FOUND");
          await client.query(
            "UPDATE player_sessions SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL",
            [account.rows[0].account_id]
          );
          banned = true;
        }
        return { reportId, targetPlayerId, decision, banned };
      });
    },

    async getOrCreateWorldClock(worldId, initialCalendarState) {
      if (typeof worldId !== "string" || !worldId.trim()) throw new TypeError("worldId is required");
      if (!initialCalendarState || typeof initialCalendarState !== "object" ||
          Array.isArray(initialCalendarState)) throw new TypeError("initialCalendarState must be an object");
      await pool.query(
        `INSERT INTO world_clocks (world_id, calendar_state)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (world_id) DO NOTHING`,
        [worldId, JSON.stringify(initialCalendarState)]
      );
      const result = await pool.query(
        "SELECT world_id, calendar_state, revision, updated_at FROM world_clocks WHERE world_id = $1",
        [worldId]
      );
      return result.rows[0] || null;
    },

    async updateWorldClock(worldId, expectedRevision, nextCalendarState) {
      if (typeof worldId !== "string" || !worldId.trim()) throw new TypeError("worldId is required");
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        throw new TypeError("expectedRevision must be a non-negative safe integer");
      }
      if (!nextCalendarState || typeof nextCalendarState !== "object" ||
          Array.isArray(nextCalendarState) || Object.getPrototypeOf(nextCalendarState) !== Object.prototype) {
        throw new TypeError("nextCalendarState must be a plain object");
      }
      for (const [field, min, max] of [
        ["year", 1, 9999], ["season", 0, 3], ["day", 1, 30], ["minuteOfDay", 0, 1439]
      ]) {
        if (!Number.isSafeInteger(nextCalendarState[field]) ||
            nextCalendarState[field] < min || nextCalendarState[field] > max) {
          throw new RangeError("World calendar " + field + " is out of range");
        }
      }
      const serialized = JSON.stringify(nextCalendarState);
      if (Buffer.byteLength(serialized, "utf8") > 4096) throw new RangeError("World calendar state exceeds 4 KiB");
      const result = await pool.query(
        `UPDATE world_clocks
         SET calendar_state = $3::jsonb, revision = revision + 1, updated_at = now()
         WHERE world_id = $1 AND revision = $2
         RETURNING world_id, calendar_state, revision, updated_at`,
        [worldId, expectedRevision, serialized]
      );
      if (!result.rows[0]) {
        const error = new Error("World clock revision conflict or world not found");
        error.code = "WORLD_CLOCK_REVISION_CONFLICT";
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
