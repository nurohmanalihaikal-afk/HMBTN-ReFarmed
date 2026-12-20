"use strict";

const crypto = require("node:crypto");
const { promisify } = require("node:util");

const scrypt = promisify(crypto.scrypt);
const PASSWORD_BYTES = 64;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const DUMMY_SALT = Buffer.from("hmbtn-auth-timing-equalization", "utf8");
const DUMMY_HASH = crypto.scryptSync("not-a-real-password", DUMMY_SALT, PASSWORD_BYTES);

function normalizeUsername(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function normalizeEmail(value) {
  if (value == null || value === "") return null;
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function validUsername(value) {
  return /^[a-z0-9_]{3,32}$/.test(value);
}

function validEmail(value) {
  return value === null || (value.length <= 320 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
}

async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw new Error("PASSWORD_POLICY");
  }
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, PASSWORD_BYTES, { N: 16384, r: 8, p: 1 });
  return "scrypt$16384$8$1$" + salt.toString("hex") + "$" + derived.toString("hex");
}

async function verifyPassword(password, encoded) {
  if (typeof password !== "string" || password.length > 128) return false;
  let salt = DUMMY_SALT, expected = DUMMY_HASH, n = 16384, r = 8, p = 1;
  if (typeof encoded === "string") {
    const parts = encoded.split("$");
    if (parts.length === 6 && parts[0] === "scrypt" &&
        parts[1] === "16384" && parts[2] === "8" && parts[3] === "1" &&
        /^[a-f0-9]{32}$/.test(parts[4]) && /^[a-f0-9]{128}$/.test(parts[5])) {
      salt = Buffer.from(parts[4], "hex");
      expected = Buffer.from(parts[5], "hex");
    }
  }
  const actual = await scrypt(password || "", salt, PASSWORD_BYTES, { N: n, r, p });
  return crypto.timingSafeEqual(actual, expected) &&
    typeof encoded === "string" && encoded.startsWith("scrypt$");
}

function createAuthService(store, options = {}) {
  if (!store || typeof store.createAccount !== "function" ||
      typeof store.findAccountByLogin !== "function" ||
      typeof store.insertSession !== "function" ||
      typeof store.resolveSession !== "function" ||
      typeof store.revokeSession !== "function") {
    throw new TypeError("A complete persistent account store is required");
  }
  const now = options.now || Date.now;
  const ttlMs = options.ttlMs ?? SESSION_TTL_MS;
  const resetSecret = options.resetSecret || process.env.PASSWORD_RESET_SECRET || "";
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 60000 || ttlMs > 30 * 24 * 60 * 60 * 1000) {
    throw new RangeError("Session TTL must be between one minute and 30 days");
  }

  async function createSession(account) {
    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(token).digest();
    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(now() + ttlMs);
    await store.insertSession({
      sessionId, accountId: account.account_id, playerId: account.player_id,
      tokenHash, expiresAt
    });
    return {
      token, expiresAt: expiresAt.toISOString(),
      player: { id: account.player_id, displayName: account.display_name,
        isOwner: account.is_owner === true }
    };
  }

  function resetCodeHash(code) {
    if (!resetSecret || resetSecret.length < 32) throw new Error("PASSWORD_RESET_NOT_CONFIGURED");
    return crypto.createHmac("sha256", resetSecret).update(code).digest();
  }

  return Object.freeze({
    async requestPasswordReset(email) {
      const normalized = normalizeEmail(email);
      if (!validEmail(normalized) || !normalized) throw new Error("INVALID_EMAIL");
      const account = await store.findAccountByLogin(normalized);
      if (account && account.status === "active" && account.email) {
        const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
        await store.createPasswordReset(account.account_id, resetCodeHash(code), new Date(now() + RESET_TTL_MS));
        if (typeof options.sendPasswordResetEmail !== "function") throw new Error("PASSWORD_RESET_EMAIL_NOT_CONFIGURED");
        await options.sendPasswordResetEmail(account.email, code);
      }
      return { ok: true };
    },

    async completePasswordReset(email, code, password) {
      const normalized = normalizeEmail(email);
      if (!validEmail(normalized) || !normalized) throw new Error("INVALID_EMAIL");
      if (typeof code !== "string" || !/^\\d{6}$/.test(code)) throw new Error("INVALID_RESET_CODE");
      const passwordHash = await hashPassword(password);
      const changed = await store.completePasswordReset(normalized, resetCodeHash(code), passwordHash);
      if (!changed) throw new Error("INVALID_OR_EXPIRED_RESET_CODE");
      return { ok: true };
    },

    async register(input = {}) {
      const username = normalizeUsername(input.username);
      const email = normalizeEmail(input.email);
      const displayName = typeof input.displayName === "string"
        ? input.displayName.trim() : username;
      if (!validUsername(username)) throw new Error("INVALID_USERNAME");
      if (!validEmail(email)) throw new Error("INVALID_EMAIL");
      if (!displayName || displayName.length > 24) throw new Error("INVALID_DISPLAY_NAME");
      const passwordHash = await hashPassword(input.password);
      const account = await store.createAccount({
        accountId: crypto.randomUUID(),
        playerId: crypto.randomUUID(),
        farmId: crypto.randomUUID(),
        username, email, passwordHash, displayName
      });
      const session = await createSession({
        ...account,
        player_id: account.player_id,
        display_name: displayName
      });
      return { account: { id: account.account_id, username: account.username,
        isOwner: account.is_owner === true }, ...session };
    },

    async login(input = {}) {
      const login = typeof input.login === "string" ? input.login.trim().toLowerCase() : "";
      const account = await store.findAccountByLogin(login);
      const valid = await verifyPassword(input.password, account && account.password_hash);
      if (!account || account.status !== "active" || !valid) {
        throw new Error("INVALID_CREDENTIALS");
      }
      const session = await createSession(account);
      return { account: { id: account.account_id, username: account.username,
        isOwner: account.is_owner === true }, ...session };
    },

    async authenticate(token) {
      if (typeof token !== "string" || token.length < 40 || token.length > 128) return null;
      const tokenHash = crypto.createHash("sha256").update(token).digest();
      const session = await store.resolveSession(tokenHash);
      if (!session) return null;
      return {
        sessionId: session.session_id,
        accountId: session.account_id,
        playerId: session.player_id,
        displayName: session.display_name,
        isOwner: session.is_owner === true
      };
    },

    async logout(token) {
      if (typeof token !== "string" || token.length < 40 || token.length > 128) return false;
      const tokenHash = crypto.createHash("sha256").update(token).digest();
      return store.revokeSession(tokenHash);
    }
  });
}

module.exports = {
  createAuthService, hashPassword, verifyPassword,
  normalizeUsername, normalizeEmail, validUsername, validEmail,
  SESSION_TTL_MS
};
