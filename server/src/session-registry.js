"use strict";

const crypto = require("node:crypto");

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function createSessionRegistry(options = {}) {
  const now = options.now || Date.now;
  const ttlMs = Number(options.ttlMs ?? DEFAULT_TTL_MS);
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 1000 || ttlMs > MAX_TTL_MS) {
    throw new RangeError("ttlMs must be an integer between 1 second and 30 days");
  }

  // Only token digests are retained. The bearer token is returned once to the
  // trusted caller and must never be logged or sent to an untrusted client.
  const sessions = new Map();

  function digest(token) {
    return crypto.createHash("sha256").update(token, "utf8").digest("hex");
  }

  function issue({ accountId, playerId }) {
    if (typeof accountId !== "string" || !accountId.trim() ||
        typeof playerId !== "string" || !playerId.trim()) {
      throw new TypeError("accountId and playerId are required");
    }
    const token = crypto.randomBytes(32).toString("base64url");
    const sessionId = crypto.randomUUID();
    const createdAt = now();
    const expiresAt = createdAt + ttlMs;
    sessions.set(digest(token), Object.freeze({
      sessionId,
      accountId,
      playerId,
      createdAt,
      expiresAt
    }));
    return Object.freeze({ token, sessionId, expiresAt });
  }

  function resolve(token) {
    if (typeof token !== "string" || token.length < 40 || token.length > 128) return null;
    const key = digest(token);
    const session = sessions.get(key);
    if (!session) return null;
    if (session.expiresAt <= now()) {
      sessions.delete(key);
      return null;
    }
    return Object.freeze({ ...session });
  }

  function revoke(token) {
    if (typeof token !== "string" || token.length < 40 || token.length > 128) return false;
    return sessions.delete(digest(token));
  }

  function revokePlayerSessions(playerId) {
    let revoked = 0;
    for (const [key, session] of sessions) {
      if (session.playerId === playerId) {
        sessions.delete(key);
        revoked += 1;
      }
    }
    return revoked;
  }

  function pruneExpired() {
    let removed = 0;
    const timestamp = now();
    for (const [key, session] of sessions) {
      if (session.expiresAt <= timestamp) {
        sessions.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  return Object.freeze({
    issue,
    resolve,
    revoke,
    revokePlayerSessions,
    pruneExpired,
    get size() { return sessions.size; }
  });
}

module.exports = { createSessionRegistry, DEFAULT_TTL_MS, MAX_TTL_MS };
