"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createPostgresStore } = require("../src/postgres-store");

function fakePool(handler = () => ({ rows: [], rowCount: 0 })) {
  const calls = [];
  let released = false;
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params, transactional: true });
      return handler(sql, params);
    },
    release() { released = true; }
  };
  const pool = {
    async connect() { return client; },
    async query(sql, params = []) {
      calls.push({ sql, params, transactional: false });
      return handler(sql, params);
    }
  };
  return { pool, calls, wasReleased: () => released };
}

test("account creation atomically creates account, profile, private farm and wallet", async () => {
  const fake = fakePool((sql) => sql.includes("INSERT INTO accounts")
    ? { rows: [{ account_id: "a-1", username: "farmer" }], rowCount: 1 }
    : { rows: [], rowCount: 1 });
  const store = createPostgresStore(fake.pool);
  const result = await store.createAccount({
    accountId: "a-1", playerId: "p-1", farmId: "f-1",
    username: "farmer", passwordHash: "scrypt-hash", displayName: "Farmer"
  });
  assert.equal(result.account_id, "a-1");
  assert.match(fake.calls[0].sql, /^BEGIN$/);
  assert.match(fake.calls.at(-1).sql, /^COMMIT$/);
  assert.equal(fake.calls.filter((call) => /INSERT INTO (accounts|player_profiles|private_farms|player_wallets)/.test(call.sql)).length, 4);
  assert.equal(fake.wasReleased(), true);
});

test("account creation rolls back all records when a dependent insert fails", async () => {
  const fake = fakePool((sql) => {
    if (sql.includes("INSERT INTO private_farms")) throw new Error("farm insert failed");
    return { rows: [], rowCount: 1 };
  });
  const store = createPostgresStore(fake.pool);
  await assert.rejects(store.createAccount({
    accountId: "a-1", playerId: "p-1", farmId: "f-1",
    username: "farmer", passwordHash: "hash", displayName: "Farmer"
  }), /farm insert failed/);
  assert.match(fake.calls.at(-1).sql, /^ROLLBACK$/);
  assert.equal(fake.wasReleased(), true);
});

test("private farm save uses optimistic revision compare-and-swap", async () => {
  const fake = fakePool((sql, params) => {
    assert.match(sql, /WHERE owner_player_id = \$1 AND revision = \$2/);
    assert.equal(params[0], "p-1");
    assert.equal(params[1], 4);
    assert.equal(JSON.parse(params[2]).gold, 120);
    return { rows: [{ owner_player_id: "p-1", revision: 5 }], rowCount: 1 };
  });
  const store = createPostgresStore(fake.pool);
  const saved = await store.savePrivateFarm("p-1", 4, { gold: 120 });
  assert.equal(saved.revision, 5);
});

test("private farm save rejects stale revisions rather than overwriting newer state", async () => {
  const fake = fakePool(() => ({ rows: [], rowCount: 0 }));
  const store = createPostgresStore(fake.pool);
  await assert.rejects(
    store.savePrivateFarm("p-1", 2, { gold: 999999 }),
    (error) => error.code === "FARM_REVISION_CONFLICT"
  );
});

test("login lookup is parameterized and returns null for empty identifiers", async () => {
  const fake = fakePool((sql, params) => {
    assert.match(sql, /lower\(a.username\) = lower\(\$1\)/);
    assert.deepEqual(params, ["Farmer@Example.test"]);
    return { rows: [{ account_id: "a-1" }], rowCount: 1 };
  });
  const store = createPostgresStore(fake.pool);
  assert.equal(await store.findAccountByLogin("  "), null);
  assert.equal((await store.findAccountByLogin("Farmer@Example.test")).account_id, "a-1");
});

test("store requires a pool with query and connect", () => {
  assert.throws(() => createPostgresStore({ query() {} }), /pool is required/);
});
