"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = Number(process.env.PORT || 8080);
const MAX_PLAYERS_PER_ROOM = Number(process.env.MAX_PLAYERS_PER_ROOM || 32);
const rooms = new Map();

function send(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}
function roomSnapshot(room) {
  return [...room.values()].map((p) => ({
    id: p.id, name: p.name, x: p.x, y: p.y, direction: p.direction
  }));
}
function leave(ws) {
  const roomId = ws.roomId;
  if (!roomId) return;
  const room = rooms.get(roomId);
  if (room) {
    room.delete(ws.playerId);
    for (const peer of room.values()) send(peer.ws, {
      type: "player_left", playerId: ws.playerId, players: roomSnapshot(room)
    });
    if (room.size === 0) rooms.delete(roomId);
  }
  ws.roomId = null;
}

const webRoot = path.join(__dirname, "..", "public");
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (req.method === "GET" && pathname === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({
      ok: true, service: "hmbtn-online-prototype",
      rooms: rooms.size,
      players: [...rooms.values()].reduce((n, room) => n + room.size, 0)
    }));
  }
  if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
    try {
      const page = fs.readFileSync(path.join(webRoot, "index.html"));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(page);
    } catch (error) {
      res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
      return res.end("Online test client is not installed.");
    }
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

const wss = new WebSocketServer({ server, maxPayload: 8 * 1024 });
wss.on("connection", (ws) => {
  ws.playerId = crypto.randomUUID();
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });
  send(ws, { type: "connected", playerId: ws.playerId, protocol: 1 });

  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch {
      return send(ws, { type: "error", code: "BAD_JSON" });
    }
    if (!msg || typeof msg.type !== "string") {
      return send(ws, { type: "error", code: "BAD_MESSAGE" });
    }

    if (msg.type === "join") {
      const roomId = String(msg.room || "town").slice(0, 40);
      const name = String(msg.name || "Farmer").trim().slice(0, 20) || "Farmer";
      leave(ws);
      if (!rooms.has(roomId)) rooms.set(roomId, new Map());
      const room = rooms.get(roomId);
      if (room.size >= MAX_PLAYERS_PER_ROOM) {
        return send(ws, { type: "error", code: "ROOM_FULL" });
      }
      ws.roomId = roomId;
      ws.name = name;
      const player = { id: ws.playerId, name, x: 0, y: 0, direction: "down", ws };
      room.set(ws.playerId, player);
      send(ws, { type: "joined", room: roomId, playerId: ws.playerId, players: roomSnapshot(room) });
      for (const peer of room.values()) {
        if (peer.id !== ws.playerId) send(peer.ws, {
          type: "player_joined", player: { id: player.id, name: player.name },
          players: roomSnapshot(room)
        });
      }
      return;
    }

    if (msg.type === "move") {
      const room = rooms.get(ws.roomId);
      const player = room && room.get(ws.playerId);
      if (!player) return send(ws, { type: "error", code: "NOT_IN_ROOM" });
      const x = Number(msg.x), y = Number(msg.y);
      if (!Number.isFinite(x) || !Number.isFinite(y) ||
          Math.abs(x) > 100000 || Math.abs(y) > 100000) {
        return send(ws, { type: "error", code: "INVALID_POSITION" });
      }
      player.x = x; player.y = y;
      player.direction = ["up", "down", "left", "right"].includes(msg.direction)
        ? msg.direction : player.direction;
      for (const peer of room.values()) if (peer.id !== ws.playerId) {
        send(peer.ws, { type: "player_moved", player: {
          id: player.id, x: player.x, y: player.y, direction: player.direction
        }});
      }
      return;
    }

    if (msg.type === "chat") {
      const room = rooms.get(ws.roomId);
      if (!room || !room.has(ws.playerId)) return send(ws, { type: "error", code: "NOT_IN_ROOM" });
      const text = String(msg.text || "").trim().slice(0, 300);
      if (!text) return;
      const packet = { type: "chat", playerId: ws.playerId, name: ws.name, text, at: Date.now() };
      for (const peer of room.values()) send(peer.ws, packet);
      return;
    }

    if (msg.type === "ping") return send(ws, { type: "pong", at: msg.at || null });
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
wss.on("close", () => clearInterval(heartbeat));

server.listen(PORT, "0.0.0.0", () => {
  console.log(`HMBTN online prototype listening on :${PORT}`);
});
