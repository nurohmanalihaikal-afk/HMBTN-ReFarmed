"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAppServer } = require("../src/index");

const TOKEN = "a".repeat(43);
const PLAYER = "11111111-1111-4111-8111-111111111111";
const FARM = "22222222-2222-4222-8222-222222222222";

async function start(t, overrides = {}) {
  const calls = [];
  const store = {
    async getOrCreateWorldClock(worldId, initialCalendarState) {
      calls.push(["getOrCreateWorldClock", worldId, initialCalendarState]);
      return { world_id: worldId, calendar_state: initialCalendarState, revision: 0, updated_at: "2026-12-18T00:00:00.000Z" };
    },
    async searchPlayers(query, excludePlayerId, limit) {
      calls.push(["searchPlayers", query, excludePlayerId, limit]);
      return [{ player_id: "33333333-3333-4333-8333-333333333333", display_name: "Farmer Two" }];
    },
    async loadPrivateFarm(playerId) {
      calls.push(["loadPrivateFarm", playerId]);
      return { farm_id: FARM, owner_player_id: playerId, farm_state: { schemaVersion: 1, calendar: { year: 1, season: 0, day: 2 }, farmName: "Test", money: 0, buildings: { coop: false, kitchen: false, barn: false, big_house: false, greenhouse: false }, fields: [], animals: [], inventory: [] }, revision: 0 };
    },
    async savePrivateFarm(playerId, revision, state) {
      calls.push(["savePrivateFarm", playerId, revision, state]);
      if (revision !== 0) {
        const error = new Error("stale"); error.code = "FARM_REVISION_CONFLICT"; throw error;
      }
      return { farm_id: FARM, owner_player_id: playerId, farm_state: state, revision: 1 };
    },
    async loadFarmForPlayer(farmId, playerId) {
      calls.push(["loadFarmForPlayer", farmId, playerId]);
      return farmId === FARM && playerId === PLAYER
        ? { farm_id: FARM, access_role: "visitor", farm_state: { schemaVersion: 1, calendar: { year: 1, season: 0, day: 2 }, farmName: "Test", money: 0, buildings: { coop: false, kitchen: false, barn: false, big_house: false, greenhouse: false }, fields: [], animals: [], inventory: [] } } : null;
    },
    async listFarmAccess() { return [{ grantee_player_id: "visitor-id", role: "visitor" }]; },
    async grantFarmAccess(...args) { calls.push(["grantFarmAccess", ...args]); return { role: args[2] }; },
    async revokeFarmAccess(...args) { calls.push(["revokeFarmAccess", ...args]); return true; }
  };
  const authService = {
    async authenticate(token) {
      return token === TOKEN ? { playerId: PLAYER, accountId: "acct", displayName: "Farmer" } : null;
    }
  };
  const app = createAppServer({
    port: 0, authService, store: overrides.store || store,
    requireSession: true
  });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  return { base: "http://127.0.0.1:" + app.server.address().port, calls };
}

const headers = { authorization: "Bearer " + TOKEN };

test("shared world clock requires authentication and returns one canonical persisted calendar", async (t) => {
  const { base, calls } = await start(t);
  const denied = await fetch(base + "/api/world/clock");
  assert.equal(denied.status, 401);

  const response = await fetch(base + "/api/world/clock", { headers });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.worldId, "00000000-0000-4000-8000-000000000001");
  assert.deepEqual(body.calendar, { year: 1, season: 0, day: 1, minuteOfDay: 360 });
  assert.equal(body.revision, 0);
  assert.equal(calls[0][0], "getOrCreateWorldClock");
});

test("private farm endpoint requires a valid bearer session", async (t) => {
  const { base } = await start(t);
  const response = await fetch(base + "/api/farm");
  assert.equal(response.status, 401);
});

test("owner loads and saves farm with optimistic revision", async (t) => {
  const { base, calls } = await start(t);
  const loaded = await fetch(base + "/api/farm", { headers });
  assert.equal(loaded.status, 200);
  assert.equal((await loaded.json()).revision, 0);

  const saved = await fetch(base + "/api/farm", {
    method: "PUT",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ expectedRevision: 0, farmState: { schemaVersion: 1, calendar: { year: 1, season: 0, day: 2 }, farmName: "Test", money: 0, buildings: { coop: false, kitchen: false, barn: false, big_house: false, greenhouse: false }, fields: [], animals: [], inventory: [] } })
  });
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).revision, 1);
  assert.equal(calls.filter((call) => call[0] === "savePrivateFarm").length, 1);
});

test("stale farm revision returns conflict without overwriting", async (t) => {
  const { base } = await start(t);
  const response = await fetch(base + "/api/farm", {
    method: "PUT",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ expectedRevision: 7, farmState: { schemaVersion: 1, calendar: { year: 1, season: 0, day: 2 }, farmName: "Test", money: 0, buildings: { coop: false, kitchen: false, barn: false, big_house: false, greenhouse: false }, fields: [], animals: [], inventory: [] } })
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "FARM_REVISION_CONFLICT");
});

test("farms remain private and foreign farm reads are denied", async (t) => {
  const { base, calls } = await start(t);
  const response = await fetch(base + "/api/farm/" + FARM, { headers });
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "FARM_NOT_FOUND");
  assert.equal(calls.some((call) => call[0] === "loadFarmForPlayer"), false);
});

test("private farm access grants are disabled", async (t) => {
  const { base, calls } = await start(t);
  const listed = await fetch(base + "/api/farm/access", { headers });
  assert.equal(listed.status, 200);
  assert.deepEqual(await listed.json(), { access: [] });

  const grant = await fetch(base + "/api/farm/access", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ playerId: "visitor-id", role: "visitor" })
  });
  assert.equal(grant.status, 403);
  assert.equal((await grant.json()).error, "PRIVATE_FARMS_DO_NOT_ALLOW_VISITORS");

  const revoke = await fetch(base + "/api/farm/access", {
    method: "DELETE",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ playerId: "visitor-id" })
  });
  assert.equal(revoke.status, 403);
  assert.equal(calls.some((call) => ["grantFarmAccess", "revokeFarmAccess", "listFarmAccess"].includes(call[0])), false);
});


test("player directory requires authentication", async (t) => {
  const { base } = await start(t);
  const response = await fetch(base + "/api/players/search?q=Fa");
  assert.equal(response.status, 401);
});

test("authenticated player search returns minimal profile data and excludes caller", async (t) => {
  const { base, calls } = await start(t);
  const response = await fetch(base + "/api/players/search?q=Fa", { headers });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    players: [{ player_id: "33333333-3333-4333-8333-333333333333", display_name: "Farmer Two" }]
  });
  assert.deepEqual(calls[0], ["searchPlayers", "Fa", PLAYER, 20]);
});

test("player search rejects queries shorter than two characters", async (t) => {
  const { base } = await start(t);
  const response = await fetch(base + "/api/players/search?q=F", { headers });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "SEARCH_QUERY_TOO_SHORT");
});
