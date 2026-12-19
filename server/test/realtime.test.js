"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");
const { createAppServer, send, MAX_BUFFERED_BYTES } = require("../src/index");
const { createSessionRegistry } = require("../src/session-registry");

async function startServer(options = {}) {
  const app = createAppServer({ port: 0, ...options });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const address = app.server.address();
  return { app, url: `ws://127.0.0.1:${address.port}`, http: `http://127.0.0.1:${address.port}` };
}

function connect(url) {
  const ws = new WebSocket(url);
  return new Promise((resolve, reject) => {
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

function nextMessage(ws, expectedType) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for ${expectedType}`));
    }, 3000);
    const onMessage = (raw) => {
      const message = JSON.parse(raw.toString());
      if (message.type !== expectedType) return;
      cleanup();
      resolve(message);
    };
    const cleanup = () => {
      clearTimeout(timer);
      ws.off("message", onMessage);
    };
    ws.on("message", onMessage);
  });
}

async function join(ws, room, name) {
  const response = nextMessage(ws, "joined");
  ws.send(JSON.stringify({ protocol: 1, type: "join", room, name }));
  return response;
}

test("health endpoint reports prototype status and live counts", async (t) => {
  const { app, http } = await startServer();
  t.after(() => app.close());
  const response = await fetch(`${http}/health`);
  assert.equal(response.status, 200);
  const health = await response.json();
  assert.equal(health.ok, true);
  assert.equal(health.productionMmo, false);
  assert.equal(health.players, 0);
});

test("two clients share presence, movement and chat in a room", async (t) => {
  const { app, url } = await startServer();
  t.after(() => app.close());
  const a = await connect(url);
  const b = await connect(url);
  t.after(() => { a.terminate(); b.terminate(); });

  const joinedA = await join(a, "mineral-town", "Farmer A");
  assert.equal(joinedA.players.length, 1);

  const peerJoined = nextMessage(a, "player_joined");
  const joinedB = await join(b, "mineral-town", "Farmer B");
  assert.equal(joinedB.players.length, 2);
  const joinedEvent = await peerJoined;
  assert.equal(joinedEvent.player.name, "Farmer B");
  assert.equal(Object.hasOwn(joinedEvent, "players"), false,
    "incremental presence events must not resend the full room roster");

  const moved = nextMessage(b, "player_moved");
  a.send(JSON.stringify({ protocol: 1, type: "move", inputSequence: 1, x: 12, y: 8, direction: "right" }));
  const movement = await moved;
  assert.equal(movement.player.x, 12);
  assert.equal(movement.player.y, 8);
  assert.equal(movement.player.direction, "right");

  const chat = nextMessage(b, "chat");
  a.send(JSON.stringify({ protocol: 1, type: "chat", text: "Halo Mineral Town!" }));
  const message = await chat;
  assert.equal(message.name, "Farmer A");
  assert.equal(message.text, "Halo Mineral Town!");
});

test("global chat reaches authenticated joined players across different zones", async (t) => {
  const sessions = createSessionRegistry();
  const tokenA = sessions.issue({ accountId: "global-a", playerId: "global-player-a" });
  const tokenB = sessions.issue({ accountId: "global-b", playerId: "global-player-b" });
  const { app, url } = await startServer({ requireSession: true, sessionRegistry: sessions });
  t.after(() => app.close());
  const a = await connect(url);
  const b = await connect(url);
  t.after(() => { a.terminate(); b.terminate(); });

  const joinedA = nextMessage(a, "joined");
  a.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/plaza", name: "Farmer A", sessionToken: tokenA.token }));
  await joinedA;
  const joinedB = nextMessage(b, "joined");
  b.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/beach", name: "Farmer B", sessionToken: tokenB.token }));
  await joinedB;

  const received = nextMessage(b, "global_chat");
  a.send(JSON.stringify({ protocol: 1, type: "global_chat", text: "Halo seluruh Mineral Town!" }));
  const message = await received;
  assert.equal(message.name, "Farmer A");
  assert.equal(message.text, "Halo seluruh Mineral Town!");
  assert.equal(message.scope, "global");
});

test("room cap rejects the next player without evicting current players", async (t) => {
  const { app, url } = await startServer({ maxPlayersPerRoom: 2 });
  t.after(() => app.close());
  const a = await connect(url);
  const b = await connect(url);
  const c = await connect(url);
  t.after(() => { a.terminate(); b.terminate(); c.terminate(); });

  await join(a, "town", "A");
  await join(b, "town", "B");
  const rejected = nextMessage(c, "error");
  c.send(JSON.stringify({ protocol: 1, type: "join", room: "town", name: "C" }));
  assert.equal((await rejected).code, "ROOM_FULL");
  assert.equal(app.rooms.get("town").size, 2);
});


test("global room limit rejects new rooms without evicting active rooms", async (t) => {
  const { app, url } = await startServer({ maxRooms: 1 });
  t.after(() => app.close());
  const a = await connect(url);
  const b = await connect(url);
  t.after(() => { a.terminate(); b.terminate(); });

  await join(a, "mineral-town", "A");
  const rejected = nextMessage(b, "error");
  b.send(JSON.stringify({ protocol: 1, type: "join", room: "town/beach", name: "B" }));
  assert.equal((await rejected).code, "ROOM_LIMIT");
  assert.equal(app.rooms.size, 1);
  assert.equal(app.rooms.get("mineral-town").size, 1);
});


test("server rejects unversioned and unsupported protocol messages", async (t) => {
  const { app, url } = await startServer();
  t.after(() => app.close());
  const ws = await connect(url);
  t.after(() => ws.terminate());

  const unversioned = nextMessage(ws, "error");
  ws.send(JSON.stringify({ type: "join", room: "town", name: "A" }));
  assert.equal((await unversioned).code, "UNSUPPORTED_PROTOCOL");

  const unsupported = nextMessage(ws, "error");
  ws.send(JSON.stringify({ protocol: 99, type: "join", room: "town", name: "A" }));
  const error = await unsupported;
  assert.equal(error.code, "UNSUPPORTED_PROTOCOL");
  assert.deepEqual(error.supported, [1]);
  assert.equal(app.rooms.size, 0);
});


test("failed room switch at global room limit preserves current membership", async (t) => {
  const { app, url } = await startServer({ maxRooms: 1 });
  t.after(() => app.close());
  const a = await connect(url);
  const b = await connect(url);
  t.after(() => { a.terminate(); b.terminate(); });

  const joinedA = await join(a, "town", "A");
  const joinedB = await join(b, "town", "B");

  const rejected = nextMessage(a, "error");
  a.send(JSON.stringify({ protocol: 1, type: "join", room: "town/beach", name: "A" }));
  assert.equal((await rejected).code, "ROOM_LIMIT");
  assert.equal(app.rooms.size, 1);
  assert.equal(app.rooms.get("town").has(joinedA.playerId), true);
  assert.equal(app.rooms.get("town").has(joinedB.playerId), true);
});


test("process connection ceiling rejects excess sockets without affecting admitted clients", async (t) => {
  const { app, url } = await startServer({ maxConnections: 1 });
  t.after(() => app.close());
  const admitted = await connect(url);
  t.after(() => admitted.terminate());

  const rejectedServerClosed = new Promise((resolve) => {
    app.wss.once("connection", (serverSocket) => serverSocket.once("close", resolve));
  });
  const rejectedPromise = new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => reject(new Error("Timed out waiting for SERVER_BUSY")), 3000);
    ws.on("message", (raw) => {
      const message = JSON.parse(raw.toString());
      if (message.type === "error") {
        clearTimeout(timer);
        resolve({ ws, message });
      }
    });
    ws.on("error", reject);
  });
  const { ws, message } = await rejectedPromise;
  t.after(() => ws.terminate());
  assert.equal(message.code, "SERVER_BUSY");
  await new Promise((resolve) => ws.once("close", resolve));
  await rejectedServerClosed;
  assert.equal(admitted.readyState, WebSocket.OPEN);
});


test("slow websocket consumers are closed before outbound queues grow unbounded", () => {
  let closeArgs = null;
  let sent = false;
  const slowSocket = {
    readyState: WebSocket.OPEN,
    bufferedAmount: MAX_BUFFERED_BYTES + 1,
    close: (...args) => { closeArgs = args; },
    send: () => { sent = true; }
  };
  assert.equal(send(slowSocket, { type: "player_moved" }), false);
  assert.deepEqual(closeArgs, [1013, "Slow consumer"]);
  assert.equal(sent, false);
});


test("movement updates are limited to nearby players and visibility changes are signaled", async (t) => {
  const { app, url } = await startServer({ interestRadius: 100 });
  t.after(() => app.close());
  const a = await connect(url);
  const b = await connect(url);
  const c = await connect(url);
  t.after(() => { a.terminate(); b.terminate(); c.terminate(); });

  const joinedA = await join(a, "town", "A");
  await join(b, "town", "B");
  await join(c, "town", "C");

  const leftA = nextMessage(a, "player_left");
  const leftB = nextMessage(b, "player_left");
  c.send(JSON.stringify({ protocol: 1, type: "move", inputSequence: 1, x: 1000, y: 0, direction: "right" }));
  const leftEventA = await leftA;
  const leftEventB = await leftB;
  assert.equal(leftEventA.reason, "out_of_range");
  assert.equal(leftEventB.reason, "out_of_range");
  assert.equal(Object.hasOwn(leftEventA, "players"), false);
  assert.equal(Object.hasOwn(leftEventB, "players"), false);

  const movedB = nextMessage(b, "player_moved");
  const distantReceivedMovement = new Promise((resolve) => {
    const onMessage = (raw) => {
      const message = JSON.parse(raw.toString());
      if (message.type === "player_moved" && message.player.id === joinedA.playerId) {
        c.off("message", onMessage);
        resolve(true);
      }
    };
    c.on("message", onMessage);
    setTimeout(() => { c.off("message", onMessage); resolve(false); }, 120);
  });
  a.send(JSON.stringify({ protocol: 1, type: "move", inputSequence: 1, x: 20, y: 0, direction: "right" }));
  assert.equal((await movedB).player.x, 20);
  assert.equal(await distantReceivedMovement, false);
});


test("movement rejects missing, duplicate and stale input sequence numbers", async (t) => {
  const { app, url } = await startServer();
  t.after(() => app.close());
  const ws = await connect(url);
  t.after(() => ws.terminate());
  await join(ws, "town", "Sequence Farmer");

  const missing = nextMessage(ws, "error");
  ws.send(JSON.stringify({ protocol: 1, type: "move", x: 10, y: 0, direction: "right" }));
  assert.equal((await missing).code, "STALE_INPUT");

  const acceptedPosition = new Promise((resolve) => {
    const poll = () => {
      const p = app.rooms.get("town").get([...app.rooms.get("town").keys()][0]);
      if (p.x === 10) return resolve(true);
      setTimeout(poll, 5);
    };
    poll();
  });
  ws.send(JSON.stringify({ protocol: 1, type: "move", inputSequence: 5, x: 10, y: 0, direction: "right" }));
  await acceptedPosition;

  const duplicate = nextMessage(ws, "error");
  await new Promise((resolve) => setTimeout(resolve, 45));
  ws.send(JSON.stringify({ protocol: 1, type: "move", inputSequence: 5, x: 99, y: 0, direction: "right" }));
  assert.equal((await duplicate).code, "STALE_INPUT");
  assert.equal(app.rooms.get("town").values().next().value.x, 10);
});


test("public zone directory exposes only registered world areas", async (t) => {
  const { app, http } = await startServer();
  t.after(() => app.close());
  const response = await fetch(`${http}/world/zones`);
  assert.equal(response.status, 200);
  const body = await response.json();
  const ids = body.zones.map((zone) => zone.id);
  assert.deepEqual(ids, [
    "town", "mineral-town", "town/plaza", "town/restaurant",
    "town/clinic", "town/library", "town/blacksmith", "town/beach",
    "town/residences", "town/festival"
  ]);
  assert.equal(body.zones.find((zone) => zone.id === "town/restaurant").label, "Restaurant and Inn");
  assert.equal(body.zones.find((zone) => zone.id === "town/library").label, "Library");
  assert.equal(body.zones.find((zone) => zone.id === "town/residences").label, "Residents' Houses");
  assert.equal(ids.includes("private-farm"), false);
});

test("identical coordinates in separate public zones never leak movement", async (t) => {
  const { app, url } = await startServer();
  t.after(() => app.close());
  const plaza = await connect(url);
  const beach = await connect(url);
  t.after(() => { plaza.terminate(); beach.terminate(); });

  await join(plaza, "town/plaza", "Plaza Farmer");
  await join(beach, "town/beach", "Beach Farmer");

  let leaked = false;
  const onMessage = (raw) => {
    const event = JSON.parse(raw.toString());
    if (event.type === "player_moved") leaked = true;
  };
  beach.on("message", onMessage);
  plaza.send(JSON.stringify({
    protocol: 1, type: "move", inputSequence: 1,
    x: 25, y: 10, direction: "right"
  }));
  await new Promise((resolve) => setTimeout(resolve, 120));
  beach.off("message", onMessage);
  assert.equal(leaked, false);
  assert.equal(app.rooms.get("town/plaza").size, 1);
  assert.equal(app.rooms.get("town/beach").size, 1);
});


test("server rejects arbitrary client-created zone identifiers", async (t) => {
  const { app, url } = await startServer();
  t.after(() => app.close());
  const ws = await connect(url);
  t.after(() => ws.terminate());
  const rejected = nextMessage(ws, "error");
  ws.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "admin-room-999", name: "Farmer" }));
  assert.equal((await rejected).code, "INVALID_ZONE");
  assert.equal(app.rooms.size, 0);
});


test("zone transition removes old presence and returns authoritative destination snapshot", async (t) => {
  const { app, url } = await startServer();
  t.after(() => app.close());
  const traveler = await connect(url);
  const resident = await connect(url);
  t.after(() => { traveler.terminate(); resident.terminate(); });

  await join(traveler, "town/plaza", "Traveler");
  await join(resident, "town/plaza", "Resident");
  const oldZoneLeft = nextMessage(resident, "player_left");

  const destinationJoined = nextMessage(traveler, "joined");
  traveler.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/beach", name: "Traveler"
  }));
  const destination = await destinationJoined;
  assert.equal(destination.zoneId, "town/beach");
  assert.equal(destination.zone.kind, "public");
  assert.equal(destination.players.length, 1);
  assert.equal((await oldZoneLeft).playerId, destination.playerId);
  assert.equal(app.rooms.get("town/plaza").size, 1);
  assert.equal(app.rooms.get("town/beach").size, 1);
});

test("authenticated joins derive farmer identity from the session and block duplicate live sockets", async (t) => {
  const sessions = createSessionRegistry();
  const issued = sessions.issue({ accountId: "account-auth-1", playerId: "farmer-auth-1" });
  const { app, url } = await startServer({ requireSession: true, sessionRegistry: sessions });
  t.after(() => app.close());

  const first = await connect(url);
  const second = await connect(url);
  t.after(() => { first.terminate(); second.terminate(); });

  const firstJoined = nextMessage(first, "joined");
  first.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza", name: "Trusted Farmer",
    sessionToken: issued.token, playerId: "attacker-chosen-id"
  }));
  const joined = await firstJoined;
  assert.equal(joined.playerId, "farmer-auth-1");
  assert.equal(joined.players[0].id, "farmer-auth-1");

  const duplicate = nextMessage(second, "error");
  second.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza", name: "Duplicate",
    sessionToken: issued.token, playerId: "farmer-auth-1"
  }));
  assert.equal((await duplicate).code, "PLAYER_ALREADY_CONNECTED");
  assert.equal(app.rooms.get("town/plaza").size, 1);

  const firstClosed = new Promise((resolve) => first.once("close", resolve));
  first.close();
  await firstClosed;
  const rejoined = nextMessage(second, "joined");
  second.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza", name: "Reconnect",
    sessionToken: issued.token
  }));
  assert.equal((await rejoined).playerId, "farmer-auth-1");
});

test("authenticated join includes the canonical shared world clock snapshot", async (t) => {
  const sessions = createSessionRegistry();
  const issued = sessions.issue({ accountId: "account-clock-1", playerId: "farmer-clock-1" });
  const calls = [];
  const store = {
    async getOrCreateWorldClock(worldId, initialCalendar) {
      calls.push([worldId, initialCalendar]);
      return {
        world_id: worldId,
        calendar_state: { year: 2, season: 1, day: 7, minuteOfDay: 540 },
        revision: "12",
        updated_at: "2026-12-18T02:00:00.000Z"
      };
    }
  };
  const { app, url } = await startServer({
    requireSession: true, sessionRegistry: sessions, store
  });
  t.after(() => app.close());

  const ws = await connect(url);
  t.after(() => ws.terminate());
  const joinedPromise = nextMessage(ws, "joined");
  ws.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza",
    sessionToken: issued.token
  }));
  const joined = await joinedPromise;

  assert.deepEqual(joined.worldClock, {
    worldId: "00000000-0000-4000-8000-000000000001",
    calendar: { year: 2, season: 1, day: 7, minuteOfDay: 540 },
    revision: 12,
    updatedAt: "2026-12-18T02:00:00.000Z"
  });
  assert.equal(calls.length, 1);
});

test("world clock read failure rejects zone join without changing current membership", async (t) => {
  const sessions = createSessionRegistry();
  const issued = sessions.issue({ accountId: "account-clock-2", playerId: "farmer-clock-2" });
  let reads = 0;
  const store = {
    async getOrCreateWorldClock() {
      reads += 1;
      if (reads > 1) throw new Error("database unavailable");
      return {
        world_id: "00000000-0000-4000-8000-000000000001",
        calendar_state: { year: 1, season: 0, day: 1, minuteOfDay: 360 },
        revision: 0, updated_at: "2026-12-18T02:00:00.000Z"
      };
    }
  };
  const { app, url } = await startServer({
    requireSession: true, sessionRegistry: sessions, store
  });
  t.after(() => app.close());

  const ws = await connect(url);
  t.after(() => ws.terminate());
  const firstJoinedPromise = nextMessage(ws, "joined");
  ws.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza",
    sessionToken: issued.token
  }));
  await firstJoinedPromise;

  const rejected = nextMessage(ws, "error");
  ws.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/beach",
    sessionToken: issued.token
  }));
  assert.equal((await rejected).code, "WORLD_CLOCK_UNAVAILABLE");
  assert.equal(app.rooms.get("town/plaza").has("farmer-clock-2"), true);
  assert.equal(app.rooms.has("town/beach"), false);
});

test("revoking a session disconnects its already joined farmer on the next message", async (t) => {
  const sessions = createSessionRegistry();
  const issued = sessions.issue({ accountId: "account-auth-2", playerId: "farmer-auth-2" });
  const { app, url } = await startServer({ requireSession: true, sessionRegistry: sessions });
  t.after(() => app.close());

  const ws = await connect(url);
  t.after(() => ws.terminate());
  const joined = nextMessage(ws, "joined");
  ws.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/beach", name: "Revocable Farmer",
    sessionToken: issued.token
  }));
  assert.equal((await joined).playerId, "farmer-auth-2");
  assert.equal(sessions.revoke(issued.token), true);

  const rejected = nextMessage(ws, "error");
  ws.send(JSON.stringify({ protocol: 1, type: "ping", at: 1 }));
  assert.equal((await rejected).code, "INVALID_SESSION");
  await new Promise((resolve) => ws.once("close", resolve));
  assert.equal(app.rooms.has("town/beach"), false);
});



test("256 concurrent clients share one zone and receive nearby movement fanout", async (t) => {
  const clientCount = 256;
  const { app, url } = await startServer({ maxPlayersPerRoom: 512, interestRadius: 500 });
  t.after(() => app.close());
  const clients = [];
  try {
    for (let i = 0; i < clientCount; i++) clients.push(await connect(url));
    t.after(() => clients.forEach((ws) => ws.terminate()));

    for (let i = 0; i < clientCount; i++) {
      const joined = await join(clients[i], "town/plaza", "Farmer " + i);
      assert.equal(joined.players.length, i + 1);
    }
    assert.equal(app.rooms.get("town/plaza").size, clientCount);

    const updates = clients.slice(1).map((ws) => nextMessage(ws, "player_moved"));
    clients[0].send(JSON.stringify({
      protocol: 1, type: "move", inputSequence: 1,
      x: 42, y: 17, direction: "right"
    }));
    const received = await Promise.all(updates);
    assert.equal(received.length, clientCount - 1);
    for (const event of received) {
      assert.equal(event.player.x, 42);
      assert.equal(event.player.y, 17);
      assert.equal(event.player.direction, "right");
    }
  } finally {
    clients.forEach((ws) => ws.terminate());
  }
});


test("spatial interest index emits enter and leave across cell boundaries", async (t) => {
  const { app, url } = await startServer({ interestRadius: 100 });
  t.after(() => app.close());
  const a = await connect(url);
  const b = await connect(url);
  t.after(() => { a.terminate(); b.terminate(); });

  await join(a, "town/plaza", "A");
  await join(b, "town/plaza", "B");

  const left = nextMessage(a, "player_left");
  b.send(JSON.stringify({ protocol: 1, type: "move", inputSequence: 1,
    x: 1000, y: 0, direction: "right" }));
  assert.equal((await left).reason, "out_of_range");

  await new Promise((resolve) => setTimeout(resolve, 60));
  const entered = nextMessage(a, "player_entered");
  b.send(JSON.stringify({ protocol: 1, type: "move", inputSequence: 2,
    x: 40, y: 0, direction: "left" }));
  assert.equal((await entered).player.x, 40);
});


test("zone directory reports live population and free slots", async (t) => {
  const { app, url, http } = await startServer({ maxPlayersPerRoom: 8 });
  t.after(() => app.close());
  const a = await connect(url);
  const b = await connect(url);
  t.after(() => { a.terminate(); b.terminate(); });

  await join(a, "town/plaza", "A");
  await join(b, "town/plaza", "B");

  const readZones = async () => {
    const response = await fetch(`${http}/world/zones`);
    assert.equal(response.status, 200);
    return (await response.json()).zones;
  };
  let zones = await readZones();
  let plaza = zones.find((zone) => zone.id === "town/plaza");
  assert.equal(plaza.playerCount, 2);
  assert.equal(plaza.capacity, 8);
  assert.equal(plaza.availableSlots, 6);

  const moved = nextMessage(a, "player_left");
  const destination = nextMessage(b, "joined");
  b.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/beach", name: "B" }));
  await Promise.all([moved, destination]);

  zones = await readZones();
  plaza = zones.find((zone) => zone.id === "town/plaza");
  const beach = zones.find((zone) => zone.id === "town/beach");
  assert.equal(plaza.playerCount, 1);
  assert.equal(beach.playerCount, 1);
});

test("chat is delivered only to players inside the spatial interest radius", async (t) => {
  const { app, url } = await startServer({ interestRadius: 100 });
  t.after(() => app.close());
  const sender = await connect(url);
  const nearby = await connect(url);
  const distant = await connect(url);
  t.after(() => { sender.terminate(); nearby.terminate(); distant.terminate(); });

  await join(sender, "town/plaza", "Sender");
  await join(nearby, "town/plaza", "Nearby");
  await join(distant, "town/plaza", "Distant");

  const left = nextMessage(sender, "player_left");
  distant.send(JSON.stringify({
    protocol: 1, type: "move", inputSequence: 1,
    x: 1000, y: 0, direction: "right"
  }));
  assert.equal((await left).reason, "out_of_range");
  await new Promise((resolve) => setTimeout(resolve, 60));

  const nearbyChat = nextMessage(nearby, "chat");
  let distantReceivedChat = false;
  const onDistantMessage = (raw) => {
    const event = JSON.parse(raw.toString());
    if (event.type === "chat") distantReceivedChat = true;
  };
  distant.on("message", onDistantMessage);
  sender.send(JSON.stringify({ protocol: 1, type: "chat", text: "Halo dari plaza!" }));

  const message = await nearbyChat;
  assert.equal(message.text, "Halo dari plaza!");
  await new Promise((resolve) => setTimeout(resolve, 120));
  distant.off("message", onDistantMessage);
  assert.equal(distantReceivedChat, false);
});

test("public zone directory exposes the agreed Mineral Town areas only", async (t) => {
  const { app, http } = await startServer();
  t.after(() => app.close());
  const response = await fetch(`${http}/world/zones`);
  assert.equal(response.status, 200);
  const payload = await response.json();
  const ids = payload.zones.map((zone) => zone.id);
  for (const id of [
    "town/plaza",
    "town/restaurant",
    "town/clinic",
    "town/library",
    "town/blacksmith",
    "town/beach",
    "town/residences",
    "town/festival"
  ]) assert.ok(ids.includes(id), `missing public zone: ${id}`);
  assert.ok(!ids.some((id) => id.startsWith("farm/")),
    "private farms must not be published as public town zones");
});


test("authenticated player cosmetics are included on join and refresh to nearby peers", async (t) => {
  const sessions = createSessionRegistry();
  const tokenA = sessions.issue({ accountId: "cosmetic-a", playerId: "cosmetic-player-a" });
  const tokenB = sessions.issue({ accountId: "cosmetic-b", playerId: "cosmetic-player-b" });
  const profiles = new Map([
    ["cosmetic-player-a", { equipped_outfit: 3, equipped_hat: "straw" }],
    ["cosmetic-player-b", { equipped_outfit: 0, equipped_hat: "none" }]
  ]);
  const store = {
    async getOrCreateWorldClock(worldId, calendar) {
      return { world_id: worldId, calendar_state: calendar, revision: 0, updated_at: new Date().toISOString() };
    },
    async getPlayerCosmetics(playerId) { return profiles.get(playerId); }
  };
  const { app, url } = await startServer({ requireSession: true, sessionRegistry: sessions, store });
  t.after(() => app.close());
  const a = await connect(url);
  const b = await connect(url);
  t.after(() => { a.terminate(); b.terminate(); });

  const joinedA = nextMessage(a, "joined");
  a.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: tokenA.token }));
  const initial = await joinedA;
  assert.equal(initial.players[0].outfit, 3);
  assert.equal(initial.players[0].hat, "straw");

  const joinedB = nextMessage(b, "joined");
  b.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: tokenB.token }));
  const snapshotB = await joinedB;
  assert.equal(snapshotB.players.find((p) => p.id === "cosmetic-player-a").outfit, 3);
  assert.equal(snapshotB.players.find((p) => p.id === "cosmetic-player-a").hat, "straw");

  profiles.set("cosmetic-player-a", { equipped_outfit: 5, equipped_hat: "bandana" });
  const updateAtPeer = nextMessage(b, "player_cosmetics");
  const updatedAtSelf = nextMessage(a, "cosmetics_updated");
  a.send(JSON.stringify({ protocol: 1, type: "cosmetics_refresh" }));
  const peerEvent = await updateAtPeer;
  const selfEvent = await updatedAtSelf;
  assert.equal(peerEvent.player.outfit, 5);
  assert.equal(peerEvent.player.hat, "bandana");
  assert.equal(selfEvent.outfit, 5);
  assert.equal(selfEvent.hat, "bandana");
});


test("only Owner GM can kick a regular online player and the target is disconnected", async (t) => {
  const identities = new Map([
    ["gm-token", { sessionId: "gm-session", accountId: "gm-account", playerId: "gm-player", displayName: "GM", isOwner: true }],
    ["farmer-token", { sessionId: "farmer-session", accountId: "farmer-account", playerId: "farmer-player", displayName: "Farmer", isOwner: false }]
  ]);
  const authService = { async authenticate(token) { return identities.get(token) || null; } };
  const store = {
    async getOrCreateWorldClock(worldId, calendar) {
      return { world_id: worldId, calendar_state: calendar, revision: 0, updated_at: new Date().toISOString() };
    },
    async getPlayerCosmetics() { return { equipped_outfit: 0, equipped_hat: "none" }; }
  };
  const { app, url } = await startServer({ requireSession: true, authService, store });
  t.after(() => app.close());
  const gm = await connect(url);
  const farmer = await connect(url);
  t.after(() => { gm.terminate(); farmer.terminate(); });

  const gmJoined = nextMessage(gm, "joined");
  gm.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: "gm-token" }));
  await gmJoined;
  const farmerJoined = nextMessage(farmer, "joined");
  farmer.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: "farmer-token" }));
  await farmerJoined;

  const kicked = nextMessage(farmer, "owner_kicked");
  const result = nextMessage(gm, "owner_kick_result");
  gm.send(JSON.stringify({ protocol: 1, type: "owner_kick", playerId: "farmer-player" }));
  assert.equal((await kicked).reason, "Removed by Owner GM");
  assert.equal((await result).ok, true);
  await new Promise((resolve) => farmer.once("close", resolve));
  assert.equal(app.rooms.get("town/plaza").has("farmer-player"), false);

  const reconnect = await connect(url);
  t.after(() => reconnect.terminate());
  const cooldownError = nextMessage(reconnect, "error");
  reconnect.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: "farmer-token"
  }));
  const rejected = await cooldownError;
  assert.equal(rejected.code, "OWNER_KICK_COOLDOWN");
  assert.ok(rejected.retryAfterMs > 0 && rejected.retryAfterMs <= 30_000);
  assert.equal(app.rooms.get("town/plaza").has("farmer-player"), false);
});

test("regular players cannot use Owner GM kick and Owner cannot kick itself", async (t) => {
  const identities = new Map([
    ["gm-token", { sessionId: "gm-session", accountId: "gm-account", playerId: "gm-player", displayName: "GM", isOwner: true }],
    ["farmer-token", { sessionId: "farmer-session", accountId: "farmer-account", playerId: "farmer-player", displayName: "Farmer", isOwner: false }]
  ]);
  const authService = { async authenticate(token) { return identities.get(token) || null; } };
  const store = {
    async getOrCreateWorldClock(worldId, calendar) {
      return { world_id: worldId, calendar_state: calendar, revision: 0, updated_at: new Date().toISOString() };
    },
    async getPlayerCosmetics() { return { equipped_outfit: 0, equipped_hat: "none" }; }
  };
  const { app, url } = await startServer({ requireSession: true, authService, store });
  t.after(() => app.close());
  const gm = await connect(url);
  const farmer = await connect(url);
  t.after(() => { gm.terminate(); farmer.terminate(); });

  const gmJoined = nextMessage(gm, "joined");
  gm.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: "gm-token" }));
  await gmJoined;
  const farmerJoined = nextMessage(farmer, "joined");
  farmer.send(JSON.stringify({ protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: "farmer-token" }));
  await farmerJoined;

  const denied = nextMessage(farmer, "error");
  farmer.send(JSON.stringify({ protocol: 1, type: "owner_kick", playerId: "gm-player" }));
  assert.equal((await denied).code, "OWNER_ONLY");

  const selfKick = nextMessage(gm, "error");
  gm.send(JSON.stringify({ protocol: 1, type: "owner_kick", playerId: "gm-player" }));
  assert.equal((await selfKick).code, "INVALID_KICK_TARGET");
  assert.equal(app.rooms.get("town/plaza").size, 2);
});

test("owner receives the fixed OWNER GM nameplate while regular players keep their display name", async (t) => {
  const identities = new Map([
    ["owner-token", {
      sessionId: "owner-session", accountId: "owner-account",
      playerId: "owner-player", displayName: "MyFarmName", isOwner: true
    }],
    ["regular-token", {
      sessionId: "regular-session", accountId: "regular-account",
      playerId: "regular-player", displayName: "Farmer Two", isOwner: false
    }]
  ]);
  const authService = {
    async authenticate(token) { return identities.get(token) || null; }
  };
  const store = {
    async getOrCreateWorldClock(worldId, calendar) {
      return { world_id: worldId, calendar_state: calendar, revision: 0, updated_at: new Date().toISOString() };
    },
    async getPlayerCosmetics() {
      return { equipped_outfit: 0, equipped_hat: "none" };
    }
  };
  const { app, url } = await startServer({ requireSession: true, authService, store });
  t.after(() => app.close());
  const owner = await connect(url);
  const regular = await connect(url);
  t.after(() => { owner.terminate(); regular.terminate(); });

  const ownerJoined = nextMessage(owner, "joined");
  owner.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: "owner-token"
  }));
  const ownerSnapshot = await ownerJoined;
  assert.equal(ownerSnapshot.players[0].name, "MyFarmName");
  assert.equal(ownerSnapshot.players[0].nameplate, "OWNER GM");
  assert.equal(ownerSnapshot.players[0].isOwner, true);

  const regularJoined = nextMessage(regular, "joined");
  const ownerSeesRegular = nextMessage(owner, "player_joined");
  regular.send(JSON.stringify({
    protocol: 1, type: "join", zoneId: "town/plaza", sessionToken: "regular-token"
  }));
  const regularSnapshot = await regularJoined;
  const regularPresence = await ownerSeesRegular;
  const ownerAtRegular = regularSnapshot.players.find((player) => player.id === "owner-player");
  assert.equal(ownerAtRegular.nameplate, "OWNER GM");
  assert.equal(ownerAtRegular.isOwner, true);
  assert.equal(regularSnapshot.players.find((player) => player.id === "regular-player").nameplate, "Farmer Two");
  assert.equal(regularPresence.player.nameplate, "Farmer Two");
  assert.equal(regularPresence.player.isOwner, false);
});
