"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAuthService } = require("../src/auth-service");

function makeStore() {
  const accounts = new Map();
  const sessions = new Map();
  const resets = new Map();
  return {
    accounts, sessions, resets,
    async createAccount(input) {
      const key = input.username.toLowerCase();
      if ([...accounts.values()].some((a) => a.username.toLowerCase() === key)) {
        const error = new Error("duplicate username"); error.code = "23505"; throw error;
      }
      const row = {
        account_id: input.accountId, username: input.username, email: input.email,
        status: "active", player_id: input.playerId, display_name: input.displayName,
        password_hash: input.passwordHash
      };
      accounts.set(key, row);
      if (input.email) accounts.set(input.email.toLowerCase(), row);
      return row;
    },
    async findAccountByLogin(login) { return accounts.get(login.toLowerCase()) || null; },
    async createPasswordReset(accountId, codeHash, expiresAt) {
      resets.set(accountId, { codeHash: Buffer.from(codeHash), expiresAt, used: false });
    },
    async completePasswordReset(email, codeHash, passwordHash) {
      const account = accounts.get(email.toLowerCase());
      if (!account) return false;
      const reset = resets.get(account.account_id);
      if (!reset || reset.used || reset.expiresAt <= new Date() || !reset.codeHash.equals(codeHash)) return false;
      reset.used = true; account.password_hash = passwordHash;
      for (const [key, session] of sessions) if (session.account_id === account.account_id) sessions.delete(key);
      return true;
    },
    async insertSession(session) {
      sessions.set(session.tokenHash.toString("hex"), {
        session_id: session.sessionId, account_id: session.accountId,
        player_id: session.playerId, expires_at: session.expiresAt,
        display_name: [...accounts.values()].find((a) => a.player_id === session.playerId).display_name
      });
    },
    async resolveSession(hash) {
      const session = sessions.get(hash.toString("hex"));
      if (!session || session.expires_at <= new Date()) return null;
      return session;
    },
    async revokeSession(hash) { return sessions.delete(hash.toString("hex")); }
  };
}

test("registration creates a durable account session without returning password material", async () => {
  const store = makeStore();
  const auth = createAuthService(store);
  const result = await auth.register({
    username: "Farmer_01", email: "FARMER@example.test",
    password: "long-strong-password", displayName: "Farmer One"
  });
  assert.equal(result.account.username, "farmer_01");
  assert.equal(result.player.displayName, "Farmer One");
  assert.ok(result.token.length >= 40);
  assert.equal(result.account.password_hash, undefined);
  assert.equal([...store.sessions.values()].length, 1);
  assert.match([...store.accounts.values()][0].password_hash, /^scrypt\$16384\$8\$1\$/);
});

test("registration rejects passwords shorter than 8 characters and invalid profile fields", async () => {
  const auth = createAuthService(makeStore());
  await assert.rejects(auth.register({ username: "ab", password: "short" }), /INVALID_USERNAME/);
  await assert.rejects(auth.register({ username: "farmer", password: "short7!" }), /PASSWORD_POLICY/);
  const accepted = await auth.register({ username: "farmer8", password: "pass1234" });
  assert.ok(accepted.token.length >= 40);
  await assert.rejects(auth.register({
    username: "farmer", email: "not-an-email", password: "long-strong-password"
  }), /INVALID_EMAIL/);
});

test("login accepts username or email and issues a fresh opaque session", async () => {
  const store = makeStore();
  const auth = createAuthService(store);
  await auth.register({
    username: "farmer", email: "farmer@example.test",
    password: "long-strong-password", displayName: "Farmer"
  });
  const byEmail = await auth.login({ login: "FARMER@example.test", password: "long-strong-password" });
  const byName = await auth.login({ login: "Farmer", password: "long-strong-password" });
  assert.notEqual(byEmail.token, byName.token);
  assert.equal((await auth.authenticate(byEmail.token)).playerId, byEmail.player.id);
});

test("login does not reveal whether account exists or password is wrong", async () => {
  const auth = createAuthService(makeStore());
  await assert.rejects(auth.login({ login: "missing", password: "wrong-password" }),
    (error) => error.message === "INVALID_CREDENTIALS");
});

test("logout revokes persistent bearer token", async () => {
  const auth = createAuthService(makeStore());
  const registered = await auth.register({
    username: "farmer", password: "long-strong-password"
  });
  assert.ok(await auth.authenticate(registered.token));
  assert.equal(await auth.logout(registered.token), true);
  assert.equal(await auth.authenticate(registered.token), null);
  assert.equal(await auth.logout(registered.token), false);
});

test("password reset revokes sessions and allows login with the new password", async () => {
  const store = makeStore(); let delivered = "";
  const auth = createAuthService(store, { resetSecret: "test-reset-secret-that-is-at-least-32-characters",
    sendPasswordResetEmail: async (_email, code) => { delivered = code; } });
  const registered = await auth.register({ username: "reset_farmer", email: "reset@example.test", password: "oldpass123" });
  await auth.requestPasswordReset("RESET@example.test");
  assert.match(delivered, /^\\d{6}$/);
  await auth.completePasswordReset("reset@example.test", delivered, "newpass123");
  assert.equal(await auth.authenticate(registered.token), null);
  const login = await auth.login({ login: "reset_farmer", password: "newpass123" });
  assert.ok(login.token.length >= 40);
  await assert.rejects(auth.completePasswordReset("reset@example.test", delivered, "another123"), /INVALID_OR_EXPIRED_RESET_CODE/);
});
test("constructor rejects a partial persistence store", () => {
  assert.throws(() => createAuthService({}), /persistent account store/);
});
