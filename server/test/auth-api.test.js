"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");
const { createAppServer } = require("../src/index");
const { createAuthService } = require("../src/auth-service");

function makeStore() {
  const accounts = new Map(), sessions = new Map();
  return {
    async createAccount(input) {
      if (accounts.has(input.username)) {
        const error = new Error("duplicate"); error.code = "23505"; throw error;
      }
      const account = {
        account_id: input.accountId, username: input.username, email: input.email,
        status: "active", player_id: input.playerId,
        display_name: input.displayName, password_hash: input.passwordHash
      };
      accounts.set(input.username, account);
      if (input.email) accounts.set(input.email, account);
      return account;
    },
    async findAccountByLogin(login) { return accounts.get(login) || null; },
    async insertSession(input) {
      sessions.set(input.tokenHash.toString("hex"), {
        session_id: input.sessionId, account_id: input.accountId,
        player_id: input.playerId, expires_at: input.expiresAt,
        display_name: [...accounts.values()].find((a) => a.player_id === input.playerId).display_name
      });
    },
    async resolveSession(hash) {
      const session = sessions.get(hash.toString("hex"));
      return session && session.expires_at > new Date() ? session : null;
    },
    async revokeSession(hash) { return sessions.delete(hash.toString("hex")); }
  };
}

async function start(t) {
  const authService = createAuthService(makeStore());
  const app = createAppServer({ port: 0, authService, requireSession: true });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  const address = app.server.address();
  return { app, base: `http://127.0.0.1:${address.port}`, ws: `ws://127.0.0.1:${address.port}` };
}

function nextMessage(socket, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout waiting for " + type)), 3000);
    socket.on("message", function handler(raw) {
      const packet = JSON.parse(raw.toString());
      if (packet.type !== type) return;
      clearTimeout(timer);
      socket.off("message", handler);
      resolve(packet);
    });
  });
}

test("HTTP registration and login return opaque tokens with no-store headers", async (t) => {
  const { base } = await start(t);
  const response = await fetch(base + "/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: "farmer01", email: "farmer@example.test",
      password: "long-strong-password", displayName: "Farmer"
    })
  });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const registered = await response.json();
  assert.ok(registered.token);
  assert.equal(registered.account.username, "farmer01");
  assert.equal(registered.password_hash, undefined);

  const login = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login: "farmer01", password: "long-strong-password" })
  });
  assert.equal(login.status, 200);
  assert.ok((await login.json()).token);
});

test("HTTP login hides credential errors and logout revokes bearer token", async (t) => {
  const { base } = await start(t);
  const bad = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login: "missing", password: "wrong-password" })
  });
  assert.equal(bad.status, 401);
  assert.deepEqual(await bad.json(), { error: "INVALID_CREDENTIALS" });

  const created = await fetch(base + "/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "farmer02", password: "long-strong-password" })
  });
  const { token } = await created.json();
  const logout = await fetch(base + "/auth/logout", {
    method: "POST", headers: { authorization: "Bearer " + token }
  });
  assert.equal(logout.status, 200);
});

test("WebSocket join uses persistent login identity and ignores forged player id", async (t) => {
  const { base, ws: url } = await start(t);
  const created = await fetch(base + "/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: "farmer03", password: "long-strong-password", displayName: "My Farmer"
    })
  });
  const { token, player } = await created.json();
  const socket = new WebSocket(url);
  t.after(() => socket.terminate());
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  const joinedPromise = nextMessage(socket, "joined");
  socket.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza",
    sessionToken: token, playerId: "forged-id"
  }));
  const joined = await joinedPromise;
  assert.equal(joined.playerId, player.id);
  assert.equal(joined.players[0].name, "My Farmer");
});

test("authenticated WebSocket rejects a missing token", async (t) => {
  const { ws: url } = await start(t);
  const socket = new WebSocket(url);
  t.after(() => socket.terminate());
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  const rejected = nextMessage(socket, "error");
  socket.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/plaza" }));
  assert.equal((await rejected).code, "INVALID_SESSION");
});

test("auth routes reject non-JSON and oversized request bodies", async (t) => {
  const { base } = await start(t);
  const wrongType = await fetch(base + "/auth/login", {
    method: "POST", headers: { "content-type": "text/plain" }, body: "x"
  });
  assert.equal(wrongType.status, 415);
  const oversized = await fetch(base + "/auth/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "x".repeat(9000) })
  });
  assert.equal(oversized.status, 413);
});
