"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");
const { createAppServer } = require("../src/index");
const { createSessionRegistry } = require("../src/session-registry");

async function startAuthenticatedServer() {
  const sessions = createSessionRegistry();
  const app = createAppServer({ port: 0, requireSession: true, sessionRegistry: sessions });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const address = app.server.address();
  return { app, sessions, url: `ws://127.0.0.1:${address.port}` };
}

function connect(url) {
  const ws = new WebSocket(url);
  return new Promise((resolve, reject) => {
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

function nextMessage(ws, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off("message", onMessage);
      reject(new Error(`Timed out waiting for ${type}`));
    }, 3000);
    function onMessage(raw) {
      const message = JSON.parse(raw.toString());
      if (message.type !== type) return;
      clearTimeout(timer);
      ws.off("message", onMessage);
      resolve(message);
    }
    ws.on("message", onMessage);
  });
}

test("authenticated join derives stable farmer identity from session, not client fields", async (t) => {
  const { app, sessions, url } = await startAuthenticatedServer();
  t.after(() => app.close());
  const issued = sessions.issue({ accountId: "account-A", playerId: "farmer-A" });
  const ws = await connect(url);
  t.after(() => ws.terminate());

  const joinedPromise = nextMessage(ws, "joined");
  ws.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza",
    sessionToken: issued.token, playerId: "forged-farmer", name: "A"
  }));
  const joined = await joinedPromise;
  assert.equal(joined.playerId, "farmer-A");
  assert.equal(joined.players[0].id, "farmer-A");
});

test("authenticated join rejects missing, forged and revoked session tokens", async (t) => {
  const { app, sessions, url } = await startAuthenticatedServer();
  t.after(() => app.close());
  const issued = sessions.issue({ accountId: "account-A", playerId: "farmer-A" });
  sessions.revoke(issued.token);
  const ws = await connect(url);
  t.after(() => ws.terminate());

  const rejected = nextMessage(ws, "error");
  ws.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza",
    sessionToken: issued.token, playerId: "farmer-A"
  }));
  assert.equal((await rejected).code, "INVALID_SESSION");
  assert.equal(app.rooms.size, 0);
});

test("reconnecting with the same session restores the same farmer identity", async (t) => {
  const { app, sessions, url } = await startAuthenticatedServer();
  t.after(() => app.close());
  const issued = sessions.issue({ accountId: "account-A", playerId: "farmer-A" });

  const first = await connect(url);
  const firstJoined = nextMessage(first, "joined");
  first.send(JSON.stringify({ protocol: 1, type: "join", room: "town", sessionToken: issued.token }));
  assert.equal((await firstJoined).playerId, "farmer-A");
  const firstClosed = new Promise((resolve) => first.once("close", resolve));
  first.terminate();
  await firstClosed;

  const second = await connect(url);
  t.after(() => second.terminate());
  const secondJoined = nextMessage(second, "joined");
  second.send(JSON.stringify({ protocol: 1, type: "join", room: "town", sessionToken: issued.token }));
  assert.equal((await secondJoined).playerId, "farmer-A");
  assert.equal(app.rooms.get("town").size, 1);
});

test("authenticated mode rejects a second live connection for the same farmer", async (t) => {
  const { app, sessions, url } = await startAuthenticatedServer();
  t.after(() => app.close());
  const issued = sessions.issue({ accountId: "account-A", playerId: "farmer-A" });
  const first = await connect(url);
  const second = await connect(url);
  t.after(() => { first.terminate(); second.terminate(); });

  const firstJoined = nextMessage(first, "joined");
  first.send(JSON.stringify({ protocol: 1, type: "join", room: "town", sessionToken: issued.token }));
  await firstJoined;

  const rejected = nextMessage(second, "error");
  second.send(JSON.stringify({ protocol: 1, type: "join", room: "town", sessionToken: issued.token }));
  assert.equal((await rejected).code, "PLAYER_ALREADY_CONNECTED");
  assert.equal(app.rooms.get("town").size, 1);
});

test("authenticated farmer cannot hold simultaneous connections in different zones", async (t) => {
  const { app, sessions, url } = await startAuthenticatedServer();
  t.after(() => app.close());
  const issued = sessions.issue({ accountId: "account-A", playerId: "farmer-A" });
  const first = await connect(url);
  const second = await connect(url);
  t.after(() => { first.terminate(); second.terminate(); });

  const joined = nextMessage(first, "joined");
  first.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: issued.token
  }));
  await joined;

  const rejected = nextMessage(second, "error");
  second.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/beach", sessionToken: issued.token
  }));
  assert.equal((await rejected).code, "PLAYER_ALREADY_CONNECTED");
  assert.equal(app.rooms.get("town/plaza").size, 1);
  assert.equal(app.rooms.has("town/beach"), false);
});

test("same authenticated connection can move between registered zones", async (t) => {
  const { app, sessions, url } = await startAuthenticatedServer();
  t.after(() => app.close());
  const issued = sessions.issue({ accountId: "account-A", playerId: "farmer-A" });
  const ws = await connect(url);
  t.after(() => ws.terminate());

  const firstJoin = nextMessage(ws, "joined");
  ws.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: issued.token
  }));
  await firstJoin;

  const secondJoin = nextMessage(ws, "joined");
  ws.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/beach", sessionToken: issued.token
  }));
  assert.equal((await secondJoin).zoneId, "town/beach");
  assert.equal(app.rooms.has("town/plaza"), false);
  assert.equal(app.rooms.get("town/beach").size, 1);
});

test("revoking a session removes its already-connected farmer on the next command", async (t) => {
  const { app, sessions, url } = await startAuthenticatedServer();
  t.after(() => app.close());
  const issued = sessions.issue({ accountId: "account-A", playerId: "farmer-A" });
  const ws = await connect(url);
  t.after(() => ws.terminate());

  const joined = nextMessage(ws, "joined");
  ws.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: issued.token
  }));
  await joined;
  assert.equal(app.rooms.get("town/plaza").size, 1);

  assert.equal(sessions.revoke(issued.token), true);
  const rejected = nextMessage(ws, "error");
  ws.send(JSON.stringify({ protocol: 1, type: "chat", text: "still here?" }));
  assert.equal((await rejected).code, "INVALID_SESSION");
  assert.equal(app.rooms.has("town/plaza"), false);
});
