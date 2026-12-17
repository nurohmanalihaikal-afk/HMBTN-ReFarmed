"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { WebSocketServer, WebSocket } = require("ws");

const DEFAULT_PORT = 8080;
const DEFAULT_ROOM_CAP = 32; // Prototype safety cap, not the final MMO world capacity.
const DEFAULT_MAX_ROOMS = 256; // Bounds memory use from arbitrary room names.
const MAX_NAME_LENGTH = 20;
const MAX_CHAT_LENGTH = 300;
const MAX_COORDINATE = 100000;
const MOVE_INTERVAL_MS = 40; // At most 25 accepted movement updates/second/player.
const CHAT_WINDOW_MS = 5000;
const CHAT_WINDOW_LIMIT = 5;
const DEFAULT_MAX_CONNECTIONS = 2000; // Safety ceiling, not a measured capacity claim.
const MAX_BUFFERED_BYTES = 256 * 1024;
const DEFAULT_INTEREST_RADIUS = 1200; // Prototype world units; calibrate against BTN scene coordinates.
const PUBLIC_ZONES = Object.freeze({
  town: { label: "Mineral Town (legacy test zone)", kind: "public" },
  "mineral-town": { label: "Mineral Town (legacy test zone)", kind: "public" },
  "town/plaza": { label: "Town Plaza", kind: "public" },
  "town/beach": { label: "Beach", kind: "public" },
  "town/clinic": { label: "Clinic", kind: "public" },
  "town/blacksmith": { label: "Blacksmith", kind: "public" },
  "town/festival": { label: "Festival Grounds", kind: "public" }
});

function send(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) return false;
  if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
    ws.close(1013, "Slow consumer");
    return false;
  }
  ws.send(JSON.stringify(payload));
  return true;
}

function isWithinInterest(a, b, radius) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy <= radius * radius;
}

function publicPlayer(p) {
  return { id: p.id, name: p.name, x: p.x, y: p.y, direction: p.direction };
}

function roomSnapshot(room, center, radius) {
  return [...room.values()]
    .filter((p) => !center || p.id === center.id || isWithinInterest(p, center, radius))
    .map(publicPlayer);
}

function cleanText(value, maxLength) {
  return String(value == null ? "" : value)
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLength);
}

function createAppServer(options = {}) {
  const port = Number(options.port ?? process.env.PORT ?? DEFAULT_PORT);
  const maxPlayersPerRoom = Math.max(2, Math.min(
    128, Number(options.maxPlayersPerRoom ?? process.env.MAX_PLAYERS_PER_ROOM ?? DEFAULT_ROOM_CAP)
  ));
  const maxRooms = Math.max(1, Math.min(
    1024, Number(options.maxRooms ?? process.env.MAX_ROOMS ?? DEFAULT_MAX_ROOMS)
  ));
  const interestRadius = Math.max(1, Math.min(100000,
    Number(options.interestRadius ?? process.env.INTEREST_RADIUS ?? DEFAULT_INTEREST_RADIUS)
  ));
  const maxConnections = Math.max(1, Math.min(10000,
    Number(options.maxConnections ?? process.env.MAX_CONNECTIONS ?? DEFAULT_MAX_CONNECTIONS)
  ));
  const rooms = new Map();
  // One authenticated farmer may own only one live world connection at a time.
  const activePlayers = new Map();
  const sessionRegistry = options.sessionRegistry || null;
  const requireSession = options.requireSession === true;
  if (requireSession && (!sessionRegistry || typeof sessionRegistry.resolve !== "function")) {
    throw new TypeError("requireSession needs a sessionRegistry with resolve(token)");
  }
  const webRoot = path.join(__dirname, "..", "public");

  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    if (req.method === "GET" && pathname === "/world/zones") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      return res.end(JSON.stringify({ zones: Object.entries(PUBLIC_ZONES).map(([id, zone]) => ({ id, ...zone })) }));
    }
    if (req.method === "GET" && pathname === "/health") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      return res.end(JSON.stringify({
        ok: true,
        service: "hmbtn-realtime-prototype",
        rooms: rooms.size,
        players: [...rooms.values()].reduce((n, room) => n + room.size, 0),
        prototypeRoomCapacity: maxPlayersPerRoom,
        prototypeRoomLimit: maxRooms,
        connections: wss.clients.size,
        processConnectionLimit: maxConnections,
        productionMmo: false
      }));
    }
    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      try {
        const page = fs.readFileSync(path.join(webRoot, "index.html"));
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        return res.end(page);
      } catch {
        res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
        return res.end("Online test client is not installed.");
      }
    }
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  });

  const wss = new WebSocketServer({ server, maxPayload: 8 * 1024 });

  function leave(ws) {
    const roomId = ws.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (room) {
      room.delete(ws.playerId);
      for (const peer of room.values()) {
        send(peer.ws, { type: "player_left", playerId: ws.playerId, players: roomSnapshot(room) });
      }
      if (room.size === 0) rooms.delete(roomId);
    }
    ws.roomId = null;
    if (activePlayers.get(ws.playerId) === ws) activePlayers.delete(ws.playerId);
  }

  wss.on("connection", (ws) => {
    if (wss.clients.size > maxConnections) {
      send(ws, { type: "error", code: "SERVER_BUSY" });
      ws.close(1013, "Server busy");
      return;
    }
    ws.connectionId = crypto.randomUUID();
    ws.playerId = requireSession ? null : ws.connectionId;
    ws.session = null;
    ws.sessionToken = null;
    ws.isAlive = true;
    ws.lastMoveAt = 0;
    ws.lastInputSequence = -1;
    ws.chatTimes = [];
    ws.on("pong", () => { ws.isAlive = true; });
    send(ws, requireSession
      ? { type: "connected", connectionId: ws.connectionId, protocol: 1, authenticationRequired: true }
      : { type: "connected", playerId: ws.playerId, connectionId: ws.connectionId, protocol: 1 });

    ws.on("message", (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch {
        return send(ws, { type: "error", code: "BAD_JSON" });
      }
      if (!msg || typeof msg.type !== "string") {
        return send(ws, { type: "error", code: "BAD_MESSAGE" });
      }

      if (msg.protocol !== 1) {
        return send(ws, { type: "error", code: "UNSUPPORTED_PROTOCOL", supported: [1] });
      }

      // Revocation must take effect for already-connected sockets, not only
      // when a client attempts its next join.
      if (requireSession && ws.session && !sessionRegistry.resolve(ws.sessionToken)) {
        leave(ws);
        ws.session = null;
        ws.sessionToken = null;
        send(ws, { type: "error", code: "INVALID_SESSION" });
        ws.close(1008, "Session expired or revoked");
        return;
      }

      if (msg.type === "join") {
        if (requireSession) {
          const session = sessionRegistry.resolve(msg.sessionToken);
          if (!session) return send(ws, { type: "error", code: "INVALID_SESSION" });
          if (ws.playerId && ws.playerId !== session.playerId) {
            return send(ws, { type: "error", code: "SESSION_IDENTITY_CHANGED" });
          }
          ws.playerId = session.playerId;
          ws.session = { sessionId: session.sessionId, accountId: session.accountId };
          ws.sessionToken = msg.sessionToken;
        }
        const roomId = cleanText(msg.zoneId || msg.room || "town", 40);
        const name = cleanText(msg.name || "Farmer", MAX_NAME_LENGTH) || "Farmer";
        if (!roomId || !PUBLIC_ZONES[roomId]) {
          return send(ws, { type: "error", code: "INVALID_ZONE", available: Object.keys(PUBLIC_ZONES) });
        }
        const activeConnection = activePlayers.get(ws.playerId);
        if (activeConnection && activeConnection !== ws) {
          return send(ws, { type: "error", code: "PLAYER_ALREADY_CONNECTED" });
        }
        const existingRoom = rooms.get(roomId);
        const existingPlayer = existingRoom && existingRoom.get(ws.playerId);
        if (existingPlayer && existingPlayer.ws !== ws) {
          return send(ws, { type: "error", code: "PLAYER_ALREADY_CONNECTED" });
        }
        if (existingRoom && existingRoom.size >= maxPlayersPerRoom &&
            !existingRoom.has(ws.playerId)) {
          return send(ws, { type: "error", code: "ROOM_FULL" });
        }

        /* Validate the destination before leaving the current room. A failed
         * room switch must not silently disconnect an active player. */
        if (!rooms.has(roomId) && rooms.size >= maxRooms) {
          return send(ws, { type: "error", code: "ROOM_LIMIT" });
        }
        const destination = rooms.get(roomId);
        if (destination && destination.size >= maxPlayersPerRoom &&
            !destination.has(ws.playerId)) {
          return send(ws, { type: "error", code: "ROOM_FULL" });
        }

        leave(ws);
        if (!rooms.has(roomId)) rooms.set(roomId, new Map());
        const room = rooms.get(roomId);

        ws.roomId = roomId;
        ws.name = name;
        const player = { id: ws.playerId, name, x: 0, y: 0, direction: "down", ws };
        room.set(ws.playerId, player);
        activePlayers.set(ws.playerId, ws);
        send(ws, { type: "joined", room: roomId, zoneId: roomId, zone: PUBLIC_ZONES[roomId], playerId: ws.playerId,
          players: roomSnapshot(room, player, interestRadius) });
        for (const peer of room.values()) {
          if (peer.id !== ws.playerId && isWithinInterest(peer, player, interestRadius)) {
            send(peer.ws, {
              type: "player_joined", player: publicPlayer(player),
              players: roomSnapshot(room, peer, interestRadius)
            });
          }
        }
        return;
      }

      if (msg.type === "move") {
        const room = rooms.get(ws.roomId);
        const player = room && room.get(ws.playerId);
        if (!player) return send(ws, { type: "error", code: "NOT_IN_ROOM" });
        const now = Date.now();
        if (now - ws.lastMoveAt < MOVE_INTERVAL_MS) {
          return send(ws, { type: "error", code: "RATE_LIMITED" });
        }
        const inputSequence = Number(msg.inputSequence);
        if (!Number.isSafeInteger(inputSequence) || inputSequence < 0 ||
            inputSequence <= ws.lastInputSequence) {
          return send(ws, { type: "error", code: "STALE_INPUT" });
        }
        const x = Number(msg.x), y = Number(msg.y);
        if (!Number.isFinite(x) || !Number.isFinite(y) ||
            Math.abs(x) > MAX_COORDINATE || Math.abs(y) > MAX_COORDINATE) {
          return send(ws, { type: "error", code: "INVALID_POSITION" });
        }
        const previousPosition = { x: player.x, y: player.y };
        ws.lastMoveAt = now;
        ws.lastInputSequence = inputSequence;
        player.x = x;
        player.y = y;
        player.direction = ["up", "down", "left", "right"].includes(msg.direction)
          ? msg.direction : player.direction;
        for (const peer of room.values()) if (peer.id !== ws.playerId) {
          const wasVisible = isWithinInterest(peer, previousPosition, interestRadius);
          const isVisible = isWithinInterest(peer, player, interestRadius);
          if (isVisible && !wasVisible) {
            send(peer.ws, { type: "player_entered", player: publicPlayer(player) });
          } else if (!isVisible && wasVisible) {
            send(peer.ws, { type: "player_left", playerId: player.id, reason: "out_of_range" });
          } else if (isVisible) {
            send(peer.ws, { type: "player_moved", player: publicPlayer(player) });
          }
        }
        return;
      }

      if (msg.type === "chat") {
        const room = rooms.get(ws.roomId);
        if (!room || !room.has(ws.playerId)) {
          return send(ws, { type: "error", code: "NOT_IN_ROOM" });
        }
        const now = Date.now();
        ws.chatTimes = ws.chatTimes.filter((at) => now - at < CHAT_WINDOW_MS);
        if (ws.chatTimes.length >= CHAT_WINDOW_LIMIT) {
          return send(ws, { type: "error", code: "CHAT_RATE_LIMITED" });
        }
        const text = cleanText(msg.text, MAX_CHAT_LENGTH);
        if (!text) return;
        ws.chatTimes.push(now);
        const packet = { type: "chat", playerId: ws.playerId, name: ws.name, text, at: now };
        for (const peer of room.values()) send(peer.ws, packet);
        return;
      }

      if (msg.type === "ping") return send(ws, { type: "pong", at: msg.at ?? null });
      send(ws, { type: "error", code: "UNKNOWN_TYPE" });
    });

    ws.on("close", () => leave(ws));
    ws.on("error", () => leave(ws));
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);
  heartbeat.unref();

  return {
    server,
    wss,
    rooms,
    port,
    maxPlayersPerRoom,
    maxRooms,
    maxConnections,
    interestRadius,
    async close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      await new Promise((resolve) => wss.close(resolve));
      if (server.listening) await new Promise((resolve) => server.close(resolve));
    }
  };
}

if (require.main === module) {
  const app = createAppServer();
  app.server.listen(app.port, "0.0.0.0", () => {
    console.log(`HMBTN realtime prototype listening on :${app.port}`);
  });
}

module.exports = { createAppServer, send, MAX_BUFFERED_BYTES, PUBLIC_ZONES };
