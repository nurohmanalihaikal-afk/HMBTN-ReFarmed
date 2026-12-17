"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createSessionRegistry } = require("../src/session-registry");

test("sessions bind a stable account and farmer identity to an opaque bearer token", () => {
  const registry = createSessionRegistry();
  const issued = registry.issue({ accountId: "account-1", playerId: "farmer-1" });

  assert.equal(typeof issued.token, "string");
  assert.ok(issued.token.length >= 40);
  assert.equal(registry.resolve(issued.token).accountId, "account-1");
  assert.equal(registry.resolve(issued.token).playerId, "farmer-1");
  assert.equal(registry.resolve(issued.token).sessionId, issued.sessionId);
  assert.equal(registry.resolve("farmer-1"), null);
});

test("expired sessions are rejected and pruned", () => {
  let clock = 10000;
  const registry = createSessionRegistry({ ttlMs: 1000, now: () => clock });
  const issued = registry.issue({ accountId: "account-1", playerId: "farmer-1" });

  assert.ok(registry.resolve(issued.token));
  clock += 1000;
  assert.equal(registry.resolve(issued.token), null);
  assert.equal(registry.pruneExpired(), 0);
  assert.equal(registry.size, 0);
});

test("a session can be revoked without affecting another farmer", () => {
  const registry = createSessionRegistry();
  const first = registry.issue({ accountId: "account-1", playerId: "farmer-1" });
  const second = registry.issue({ accountId: "account-2", playerId: "farmer-2" });

  assert.equal(registry.revoke(first.token), true);
  assert.equal(registry.resolve(first.token), null);
  assert.ok(registry.resolve(second.token));
  assert.equal(registry.revoke(first.token), false);
});

test("all active sessions for a farmer can be revoked", () => {
  const registry = createSessionRegistry();
  const first = registry.issue({ accountId: "account-1", playerId: "farmer-1" });
  const second = registry.issue({ accountId: "account-1", playerId: "farmer-1" });
  const other = registry.issue({ accountId: "account-2", playerId: "farmer-2" });

  assert.equal(registry.revokePlayerSessions("farmer-1"), 2);
  assert.equal(registry.resolve(first.token), null);
  assert.equal(registry.resolve(second.token), null);
  assert.ok(registry.resolve(other.token));
});

test("session creation rejects missing identities and unsafe TTL values", () => {
  const registry = createSessionRegistry();
  assert.throws(() => registry.issue({ accountId: "account-1" }), /accountId and playerId/);
  assert.throws(() => createSessionRegistry({ ttlMs: 999 }), /ttlMs/);
  assert.throws(() => createSessionRegistry({ ttlMs: 31 * 24 * 60 * 60 * 1000 }), /ttlMs/);
});
