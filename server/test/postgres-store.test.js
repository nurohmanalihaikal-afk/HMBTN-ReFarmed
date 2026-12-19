"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createPostgresStore } = require("../src/postgres-store");
const { emptyFarmState } = require("../src/farm-domain");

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

test("world clock bootstrap is idempotent and returns the persisted calendar", async () => {
  const persisted = {
    world_id: "00000000-0000-4000-8000-000000000001",
    calendar_state: { year: 2, season: 1, day: 9, minuteOfDay: 480 },
    revision: 7,
    updated_at: "2026-12-18T00:00:00.000Z"
  };
  const fake = fakePool((sql, params) => {
    if (sql.includes("INSERT INTO world_clocks")) {
      assert.match(sql, /ON CONFLICT \(world_id\) DO NOTHING/);
      assert.equal(params[0], persisted.world_id);
      assert.deepEqual(JSON.parse(params[1]), { year: 1, season: 0, day: 1, minuteOfDay: 360 });
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes("SELECT world_id, calendar_state")) {
      assert.deepEqual(params, [persisted.world_id]);
      return { rows: [persisted], rowCount: 1 };
    }
    throw new Error("Unexpected SQL: " + sql);
  });
  const store = createPostgresStore(fake.pool);
  const clock = await store.getOrCreateWorldClock(persisted.world_id, {
    year: 1, season: 0, day: 1, minuteOfDay: 360
  });
  assert.deepEqual(clock, persisted);
  assert.equal(fake.calls.length, 2);
});

test("world clock updates use revision compare-and-swap and validate BTN calendar fields", async () => {
  const expected = {
    year: 1, season: 0, day: 1, minuteOfDay: 361
  };
  const fake = fakePool((sql, params) => {
    if (!sql.includes("UPDATE world_clocks")) throw new Error("Unexpected SQL: " + sql);
    assert.match(sql, /WHERE world_id = \$1 AND revision = \$2/);
    assert.deepEqual(params, [
      "00000000-0000-4000-8000-000000000001", 4, JSON.stringify(expected)
    ]);
    return { rows: [{
      world_id: params[0], calendar_state: expected, revision: 5,
      updated_at: "2026-12-18T00:00:00.000Z"
    }], rowCount: 1 };
  });
  const store = createPostgresStore(fake.pool);
  const saved = await store.updateWorldClock(
    "00000000-0000-4000-8000-000000000001", 4, expected
  );
  assert.equal(saved.revision, 5);
  assert.equal(fake.calls.length, 1);
});

test("world clock rejects stale revisions and invalid calendar values", async () => {
  const fake = fakePool(() => ({ rows: [], rowCount: 0 }));
  const store = createPostgresStore(fake.pool);
  await assert.rejects(
    store.updateWorldClock("world-1", 2, {
      year: 1, season: 0, day: 1, minuteOfDay: 360
    }),
    (error) => error.code === "WORLD_CLOCK_REVISION_CONFLICT"
  );
  await assert.rejects(
    store.updateWorldClock("world-1", 2, {
      year: 1, season: 4, day: 1, minuteOfDay: 360
    }),
    /season is out of range/
  );
  assert.equal(fake.calls.length, 1);
});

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
    if (!sql.includes("UPDATE private_farms")) return { rows: [], rowCount: 1 };
    assert.match(sql, /WHERE owner_player_id = \$1 AND revision = \$2/);
    assert.equal(params[0], "p-1");
    assert.equal(params[1], 4);
    assert.equal(JSON.parse(params[2]).money, 120);
    return { rows: [{ owner_player_id: "p-1", revision: 5 }], rowCount: 1 };
  });
  const store = createPostgresStore(fake.pool);
  const saved = await store.savePrivateFarm("p-1", 4, { ...emptyFarmState(), money: 120 });
  assert.equal(saved.revision, 5);
});
test("private farm save rejects stale revisions rather than overwriting newer state", async () => {
  const fake = fakePool(() => ({ rows: [], rowCount: 0 }));
  const store = createPostgresStore(fake.pool);
  await assert.rejects(
    store.savePrivateFarm("p-1", 2, { ...emptyFarmState(), money: 999999 }),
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

test("private farm save atomically writes the current state and immutable revision checksum", async () => {
  const fake = fakePool((sql, params) => {
    if (sql.includes("UPDATE private_farms")) {
      assert.equal(params[0], "p-1");
      assert.equal(params[1], 3);
      return { rows: [{
        farm_id: "f-1", owner_player_id: "p-1",
        farm_state: { day: 8, crops: [{ x: 2, y: 4 }] }, revision: 4
      }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO player_save_revisions")) {
      assert.equal(params[0], "p-1");
      assert.equal(params[1], 4);
      assert.deepEqual(JSON.parse(params[2]), { ...emptyFarmState(), calendar: { year: 1, season: 0, day: 8 }, money: 120 });
      assert.match(params[3], /^[a-f0-9]{64}$/);
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });
  const store = createPostgresStore(fake.pool);
  const saved = await store.savePrivateFarm("p-1", 3, { ...emptyFarmState(), calendar: { year: 1, season: 0, day: 8 }, money: 120 });
  assert.equal(saved.revision, 4);
  assert.match(fake.calls[0].sql, /^BEGIN$/);
  assert.match(fake.calls.at(-1).sql, /^COMMIT$/);
  assert.ok(fake.calls.some((call) => call.sql.includes("INSERT INTO player_save_revisions")));
});

test("private farm access is constrained to active owner-granted permission", async () => {
  const fake = fakePool((sql, params) => {
    if (sql.includes("SELECT f.farm_id")) {
      assert.match(sql, /fa\.revoked_at IS NULL/);
      assert.match(sql, /fa\.expires_at > now\(\)/);
      assert.deepEqual(params, ["farm-1", "visitor-1"]);
      return { rows: [{ farm_id: "farm-1", access_role: "visitor" }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO farm_access")) {
      assert.match(sql, /ON CONFLICT/);
      assert.deepEqual(params, ["owner-1", "visitor-1", "editor", null]);
      return { rows: [{ role: "editor" }], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });
  const store = createPostgresStore(fake.pool);
  const farm = await store.loadFarmForPlayer("farm-1", "visitor-1");
  assert.equal(farm.access_role, "visitor");
  const access = await store.grantFarmAccess("owner-1", "visitor-1", "editor");
  assert.equal(access.role, "editor");
});

test("private farm save enforces payload size and valid JSON object", async () => {
  const fake = fakePool();
  const store = createPostgresStore(fake.pool);
  await assert.rejects(store.savePrivateFarm("p-1", 0, []), /must be an object/);
  await assert.rejects(store.savePrivateFarm("p-1", 0, { ...emptyFarmState(), schemaVersion: 99 }), /schemaVersion/);
  assert.equal(fake.calls.length, 0);
});


test("player directory search is parameterized, prefix-only and excludes the requester", async () => {
  const fake = fakePool((sql, params) => {
    assert.match(sql, /left\(lower\(p\.display_name\), length\(lower\(\$1\)\)\) = lower\(\$1\)/);
    assert.match(sql, /a\.status = 'active'/);
    assert.match(sql, /p\.player_id <> \$2/);
    assert.deepEqual(params, ["Farm", "self-player", 10]);
    return { rows: [{ player_id: "other-player", display_name: "Farmer Two" }], rowCount: 1 };
  });
  const store = createPostgresStore(fake.pool);
  const players = await store.searchPlayers("Farm", "self-player", 10);
  assert.deepEqual(players, [{ player_id: "other-player", display_name: "Farmer Two" }]);
});

test("player directory search clamps result limit and skips too-short queries", async () => {
  const fake = fakePool((sql, params) => {
    assert.equal(params[2], 20);
    return { rows: [], rowCount: 0 };
  });
  const store = createPostgresStore(fake.pool);
  assert.deepEqual(await store.searchPlayers("x", "self-player", 1000), []);
  assert.equal(fake.calls.length, 0);
  assert.deepEqual(await store.searchPlayers("Farm", "self-player", 1000), []);
  assert.equal(fake.calls.length, 1);
});


test("player report creation is parameterized and rejects self-reporting", async () => {
  const fake = fakePool((sql, params) => {
    assert.match(sql, /INSERT INTO moderation_reports/);
    assert.deepEqual(params.slice(1), [
      "reporter-1", "target-1", "cheating", "speed hack"
    ]);
    return { rows: [{ report_id: params[0], status: "open" }], rowCount: 1 };
  });
  const store = createPostgresStore(fake.pool);
  const report = await store.createPlayerReport(
    "reporter-1", "target-1", "cheating", "speed hack"
  );
  assert.equal(report.status, "open");
  await assert.rejects(
    store.createPlayerReport("same-player", "same-player", "cheating", ""),
    /Invalid report target/
  );
});

test("confirmed moderation report permanently bans target and revokes every active session", async () => {
  const fake = fakePool((sql, params) => {
    if (sql.includes("SELECT report_id, target_player_id")) {
      assert.match(sql, /status = 'open' FOR UPDATE/);
      return { rows: [{ report_id: "report-1", target_player_id: "target-1" }], rowCount: 1 };
    }
    if (sql.includes("UPDATE moderation_reports")) {
      assert.deepEqual(params, ["report-1", "confirmed", "owner-account"]);
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("UPDATE accounts")) {
      assert.match(sql, /status = 'banned'/);
      return { rows: [{ account_id: "target-account" }], rowCount: 1 };
    }
    if (sql.includes("UPDATE player_sessions")) {
      assert.deepEqual(params, ["target-account"]);
      return { rows: [], rowCount: 3 };
    }
    throw new Error("Unexpected SQL: " + sql);
  });
  const store = createPostgresStore(fake.pool);
  const result = await store.resolveModerationReport(
    "report-1", "confirmed", "owner-account"
  );
  assert.deepEqual(result, {
    reportId: "report-1", targetPlayerId: "target-1",
    decision: "confirmed", banned: true
  });
  assert.match(fake.calls[0].sql, /^BEGIN$/);
  assert.match(fake.calls.at(-1).sql, /^COMMIT$/);
  assert.equal(fake.wasReleased(), true);
});

test("rejected moderation report does not ban or revoke target account", async () => {
  const fake = fakePool((sql) => {
    if (sql.includes("SELECT report_id, target_player_id"))
      return { rows: [{ report_id: "report-2", target_player_id: "target-2" }], rowCount: 1 };
    if (sql.includes("UPDATE moderation_reports")) return { rows: [], rowCount: 1 };
    throw new Error("Unexpected SQL: " + sql);
  });
  const store = createPostgresStore(fake.pool);
  const result = await store.resolveModerationReport("report-2", "rejected", "owner-account");
  assert.equal(result.banned, false);
  assert.equal(fake.calls.some((call) => call.sql.includes("UPDATE accounts")), false);
  assert.equal(fake.calls.some((call) => call.sql.includes("UPDATE player_sessions")), false);
});
