"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { validateFarmState } = require("./farm-domain");
const { WebSocketServer, WebSocket } = require("ws");

const DEFAULT_PORT = 8080;
const DEFAULT_ROOM_CAP = 128; // Configured admission ceiling, not a measured capacity claim.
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
const DEFAULT_WORLD_ID = "00000000-0000-4000-8000-000000000001";
const INITIAL_WORLD_CALENDAR = Object.freeze({
  year: 1, season: 0, day: 1, minuteOfDay: 360
});
const PUBLIC_ZONES = Object.freeze({
  town: { label: "Mineral Town (legacy test zone)", kind: "public" },
  "mineral-town": { label: "Mineral Town (legacy test zone)", kind: "public" },
  "town/plaza": { label: "Town Plaza and Town Hall", kind: "public" },
  "town/restaurant": { label: "Restaurant and Inn", kind: "public" },
  "town/clinic": { label: "Clinic", kind: "public" },
  "town/library": { label: "Library", kind: "public" },
  "town/blacksmith": { label: "Blacksmith and Craftspeople", kind: "public" },
  "town/beach": { label: "Beach", kind: "public" },
  "town/residences": { label: "Residents' Houses", kind: "public" },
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
  const isOwner = p.isOwner === true;
  return { id: p.id, name: p.name, nameplate: isOwner ? "OWNER GM" : p.name,
    x: p.x, y: p.y, direction: p.direction,
    outfit: Number.isInteger(p.outfit) ? p.outfit : 0,
    hat: typeof p.hat === "string" ? p.hat : "none",
    isOwner };
}

function roomSnapshot(room, center, radius, spatial, cellSize) {
  const ids = center && spatial
    ? spatialNearby(spatial, center, cellSize || radius)
    : room.keys();
  const result = [];
  for (const id of ids) {
    const player = room.get(id);
    if (player && (!center || player.id === center.id || isWithinInterest(player, center, radius)))
      result.push(publicPlayer(player));
  }
  return result;
}

/* Spatial hash: movement fanout inspects adjacent cells, not every player in a zone. */
function spatialCellKey(x, y, cellSize) {
  return Math.floor(x / cellSize) + ":" + Math.floor(y / cellSize);
}
function spatialAdd(index, player, cellSize) {
  const key = spatialCellKey(player.x, player.y, cellSize);
  let cell = index.get(key);
  if (!cell) index.set(key, cell = new Set());
  cell.add(player.id);
  player.spatialCell = key;
}
function spatialRemove(index, player) {
  if (!index || !player || !player.spatialCell) return;
  const cell = index.get(player.spatialCell);
  if (cell) {
    cell.delete(player.id);
    if (cell.size === 0) index.delete(player.spatialCell);
  }
  player.spatialCell = null;
}
function spatialNearby(index, point, cellSize) {
  const found = new Set();
  if (!index || !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return found;
  const cx = Math.floor(point.x / cellSize), cy = Math.floor(point.y / cellSize);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const cell = index.get((cx + dx) + ":" + (cy + dy));
    if (cell) for (const id of cell) found.add(id);
  }
  return found;
}

function cleanText(value, maxLength) {
  return String(value == null ? "" : value)
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLength);
}

async function readJsonBody(req, maxBytes = 8 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const error = new Error("BODY_TOO_LARGE");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    const error = new Error("BAD_JSON");
    error.statusCode = 400;
    throw error;
  }
}

function createAppServer(options = {}) {
  const port = Number(options.port ?? process.env.PORT ?? DEFAULT_PORT);
  const maxPlayersPerRoom = Math.max(2, Math.min(
    4096, Number(options.maxPlayersPerRoom ?? process.env.MAX_PLAYERS_PER_ROOM ?? DEFAULT_ROOM_CAP)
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
  const roomSpatial = new Map();
  // One authenticated farmer may own only one live world connection at a time.
  const activePlayers = new Map();
  const sessionRegistry = options.sessionRegistry || null;
  const authService = options.authService || null;
  const requireSession = options.requireSession === true;
  if (requireSession &&
      !(authService && typeof authService.authenticate === "function") &&
      !(sessionRegistry && typeof sessionRegistry.resolve === "function")) {
    throw new TypeError("requireSession needs authService.authenticate(token) or sessionRegistry.resolve(token)");
  }
  const authAttempts = new Map();
  const webRoot = path.join(__dirname, "..", "public");

  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const json = (status, payload) => {
      res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff"
      });
      res.end(JSON.stringify(payload));
    };

    if (pathname === "/api/world/clock" && req.method === "GET") {
      if (!authService || !options.store ||
          typeof options.store.getOrCreateWorldClock !== "function") {
        return json(503, { error: "WORLD_CLOCK_NOT_CONFIGURED" });
      }
      const bearer = /^Bearer ([A-Za-z0-9_-]{40,128})$/.exec(req.headers.authorization || "");
      if (!bearer) return json(401, { error: "INVALID_SESSION" });
      let identity;
      try { identity = await authService.authenticate(bearer[1]); }
      catch { return json(503, { error: "AUTH_SERVICE_ERROR" }); }
      if (!identity) return json(401, { error: "INVALID_SESSION" });
      try {
        const clock = await options.store.getOrCreateWorldClock(
          DEFAULT_WORLD_ID, INITIAL_WORLD_CALENDAR
        );
        if (!clock) return json(503, { error: "WORLD_CLOCK_UNAVAILABLE" });
        return json(200, {
          worldId: clock.world_id,
          calendar: clock.calendar_state,
          revision: Number(clock.revision),
          updatedAt: clock.updated_at
        });
      } catch (error) {
        console.error("World clock read failed:", error.message);
        return json(503, { error: "WORLD_CLOCK_UNAVAILABLE" });
      }
    }

    if (pathname === "/api/player/reports" && req.method === "POST") {
      if (!authService || !options.store ||
          typeof options.store.createPlayerReport !== "function")
        return json(503, { error: "REPORTING_NOT_CONFIGURED" });
      const bearer = /^Bearer ([A-Za-z0-9_-]{40,128})$/.exec(req.headers.authorization || "");
      if (!bearer) return json(401, { error: "INVALID_SESSION" });
      let identity;
      try { identity = await authService.authenticate(bearer[1]); }
      catch { return json(503, { error: "AUTH_SERVICE_ERROR" }); }
      if (!identity) return json(401, { error: "INVALID_SESSION" });
      if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json")
        return json(415, { error: "JSON_REQUIRED" });
      try {
        const body = await readJsonBody(req, 4096);
        const report = await options.store.createPlayerReport(
          identity.playerId, body.targetPlayerId, body.reason, body.details || ""
        );
        return json(201, { report });
      } catch (error) {
        if (error.code === "REPORT_PLAYER_NOT_FOUND" || error instanceof TypeError)
          return json(400, { error: error.code || "INVALID_REPORT" });
        console.error("Player report failed:", error.message);
        return json(503, { error: "REPORT_SERVICE_UNAVAILABLE" });
      }
    }

    if (pathname.startsWith("/api/owner/reports")) {
      if (!authService || !options.store ||
          typeof options.store.listModerationReports !== "function" ||
          typeof options.store.resolveModerationReport !== "function")
        return json(503, { error: "MODERATION_NOT_CONFIGURED" });
      const bearer = /^Bearer ([A-Za-z0-9_-]{40,128})$/.exec(req.headers.authorization || "");
      if (!bearer) return json(401, { error: "INVALID_SESSION" });
      let identity;
      try { identity = await authService.authenticate(bearer[1]); }
      catch { return json(503, { error: "AUTH_SERVICE_ERROR" }); }
      if (!identity) return json(401, { error: "INVALID_SESSION" });
      if (identity.isOwner !== true) return json(403, { error: "OWNER_ONLY" });

      if (pathname === "/api/owner/reports" && req.method === "GET") {
        const status = new URL(req.url, "http://localhost").searchParams.get("status") || "open";
        try {
          const reports = await options.store.listModerationReports(status, 100);
          return json(200, { reports });
        } catch (error) {
          return json(400, { error: "INVALID_REPORT_FILTER" });
        }
      }

      const match = /^\/api\/owner\/reports\/([0-9a-f-]{36})\/resolve$/.exec(pathname);
      if (match && req.method === "POST") {
        if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json")
          return json(415, { error: "JSON_REQUIRED" });
        try {
          const body = await readJsonBody(req, 2048);
          if (!["confirmed", "rejected"].includes(body.decision))
            return json(400, { error: "INVALID_MODERATION_DECISION" });
          const result = await options.store.resolveModerationReport(
            match[1], body.decision, identity.accountId
          );
          if (result.banned) {
            const targetSocket = activePlayers.get(result.targetPlayerId);
            if (targetSocket) {
              leave(targetSocket);
              targetSocket.close(1008, "Permanent account ban");
            }
          }
          return json(200, { result });
        } catch (error) {
          if (error.code === "REPORT_NOT_OPEN")
            return json(409, { error: "REPORT_NOT_OPEN" });
          console.error("Moderation decision failed:", error.message);
          return json(503, { error: "MODERATION_ACTION_FAILED" });
        }
      }
      return json(404, { error: "NOT_FOUND" });
    }

    if (pathname === "/api/players/search" && req.method === "GET") {
      if (!authService || !options.store) return json(503, { error: "PLAYER_DIRECTORY_NOT_CONFIGURED" });
      const bearer = /^Bearer ([A-Za-z0-9_-]{40,128})$/.exec(req.headers.authorization || "");
      if (!bearer) return json(401, { error: "INVALID_SESSION" });
      let identity;
      try { identity = await authService.authenticate(bearer[1]); }
      catch { return json(503, { error: "AUTH_SERVICE_ERROR" }); }
      if (!identity) return json(401, { error: "INVALID_SESSION" });
      const query = cleanText(new URL(req.url, "http://localhost").searchParams.get("q"), 24);
      if (query.length < 2) return json(400, { error: "SEARCH_QUERY_TOO_SHORT" });
      try {
        const players = await options.store.searchPlayers(query, identity.playerId, 20);
        return json(200, { players });
      } catch (error) {
        console.error("Player search failed:", error.message);
        return json(503, { error: "PLAYER_DIRECTORY_UNAVAILABLE" });
      }
    }

    if (pathname === "/api/player/cosmetics") {
      if (!authService || !options.store ||
          typeof options.store.getPlayerCosmetics !== "function" ||
          typeof options.store.equipPlayerCosmetics !== "function") {
        return json(503, { error: "COSMETICS_NOT_CONFIGURED" });
      }
      const bearer = /^Bearer ([A-Za-z0-9_-]{40,128})$/.exec(req.headers.authorization || "");
      if (!bearer) return json(401, { error: "INVALID_SESSION" });
      let identity;
      try { identity = await authService.authenticate(bearer[1]); }
      catch { return json(503, { error: "AUTH_SERVICE_ERROR" }); }
      if (!identity) return json(401, { error: "INVALID_SESSION" });
      try {
        if (req.method === "GET") {
          const cosmetics = await options.store.getPlayerCosmetics(identity.playerId);
          return json(200, cosmetics);
        }
        if (req.method === "POST") {
          if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json")
            return json(415, { error: "JSON_REQUIRED" });
          const body = await readJsonBody(req, 2048);
          const outfits = new Set([1, 2, 3, 4, 5, 6, 8, 9, 10, 11]);
          const hats = new Set(["straw", "blue_cap", "bandana"]);
          const kind = body.kind;
          const itemId = body.itemId;
          const valid = kind === "outfit" ? Number.isInteger(itemId) && outfits.has(itemId)
            : kind === "hat" && typeof itemId === "string" && hats.has(itemId);
          if (!valid) return json(400, { error: "INVALID_COSMETIC_ITEM" });
          /* Owner GM purchases are free; ownership is derived from the authenticated account. */
          const price = identity.isOwner === true ? 0 : (kind === "outfit" ? 3000 : 1500);
          const key = typeof body.idempotencyKey === "string" &&
            /^[a-zA-Z0-9_-]{8,80}$/.test(body.idempotencyKey)
            ? body.idempotencyKey : null;
          if (!key) return json(400, { error: "IDEMPOTENCY_KEY_REQUIRED" });
          const result = await options.store.purchasePlayerCosmetic(
            identity.playerId, kind, itemId, price, key
          );
          return json(200, result);
        }
        if (req.method === "PUT") {
          if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json")
            return json(415, { error: "JSON_REQUIRED" });
          const body = await readJsonBody(req, 2048);
          const outfit = body.outfit;
          const hat = body.hat;
          const allowedOutfits = new Set([0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11]);
          const allowedHats = new Set(["none", "straw", "blue_cap", "bandana"]);
          if (!Number.isInteger(outfit) || !allowedOutfits.has(outfit) ||
              typeof hat !== "string" || !allowedHats.has(hat))
            return json(400, { error: "INVALID_COSMETIC_SELECTION" });
          const cosmetics = await options.store.equipPlayerCosmetics(identity.playerId, outfit, hat);
          return json(200, cosmetics);
        }
        res.setHeader("allow", "GET, PUT");
        return json(405, { error: "METHOD_NOT_ALLOWED" });
      } catch (error) {
        if (error.code === "COSMETIC_NOT_OWNED")
          return json(403, { error: "COSMETIC_NOT_OWNED" });
        console.error("Player cosmetics request failed:", error.message);
        return json(503, { error: "COSMETICS_UNAVAILABLE" });
      }
    }
    if (pathname.startsWith("/api/farm")) {
      if (!authService || !options.store) return json(503, { error: "FARM_SERVICE_NOT_CONFIGURED" });
      const bearer = /^Bearer ([A-Za-z0-9_-]{40,128})$/.exec(req.headers.authorization || "");
      if (!bearer) return json(401, { error: "INVALID_SESSION" });
      let identity;
      try { identity = await authService.authenticate(bearer[1]); }
      catch { return json(503, { error: "AUTH_SERVICE_ERROR" }); }
      if (!identity) return json(401, { error: "INVALID_SESSION" });
      const store = options.store;
      try {
        if (pathname === "/api/farm" && req.method === "GET") {
          const farm = await store.loadPrivateFarm(identity.playerId);
          return farm ? json(200, farm) : json(404, { error: "FARM_NOT_FOUND" });
        }
        const sharedFarmMatch = /^\/api\/farm\/([0-9a-f-]{36})$/.exec(pathname);
        if (sharedFarmMatch && req.method === "GET") {
          /* Farms are private per the locked product design; no visitor access is enabled. */
          return json(404, { error: "FARM_NOT_FOUND" });
        }
        if (pathname === "/api/farm" && req.method === "PUT") {
          if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") return json(415, { error: "JSON_REQUIRED" });
          const body = await readJsonBody(req, 256 * 1024);
          validateFarmState(body.farmState);
          const saved = await store.savePrivateFarm(identity.playerId, body.expectedRevision, body.farmState);
          return json(200, saved);
        }
        if (pathname === "/api/farm/access" && req.method === "GET")
          return json(200, { access: [] });
        if (pathname === "/api/farm/access" &&
            (req.method === "POST" || req.method === "DELETE")) {
          return json(403, { error: "PRIVATE_FARMS_DO_NOT_ALLOW_VISITORS" });
        }
        return json(404, { error: "NOT_FOUND" });
      } catch (error) {
        const status = error.code === "FARM_REVISION_CONFLICT" ? 409 : error.code === "FARM_NOT_FOUND" ? 404 : error.code === "INVALID_FARM_STATE" || error instanceof TypeError || error instanceof RangeError ? 400 : 500;
        if (status === 500) console.error("Farm request failed:", error.message);
        return json(status, { error: status === 500 ? "FARM_SERVICE_ERROR" : error.code || "INVALID_FARM_REQUEST" });
      }
    }
    if (req.method === "POST" && ["/auth/register", "/auth/login", "/auth/logout"].includes(pathname)) {
      if (!authService) return json(503, { error: "AUTH_NOT_CONFIGURED" });
      const now = Date.now();
      const address = req.socket.remoteAddress || "unknown";
      const attempts = (authAttempts.get(address) || []).filter((time) => now - time < 5 * 60 * 1000);
      if (attempts.length >= 20) return json(429, { error: "RATE_LIMITED" });
      attempts.push(now);
      authAttempts.set(address, attempts);
      try {
        if (pathname === "/auth/logout") {
          const match = /^Bearer ([A-Za-z0-9_-]{40,128})$/.exec(req.headers.authorization || "");
          if (!match) return json(401, { error: "INVALID_SESSION" });
          const revoked = await authService.logout(match[1]);
          return json(revoked ? 200 : 401, { ok: revoked });
        }
        if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
          return json(415, { error: "JSON_REQUIRED" });
        }
        const input = await readJsonBody(req);
        if (pathname === "/auth/register") {
          const result = await authService.register(input);
          return json(201, result);
        }
        const result = await authService.login(input);
        return json(200, result);
      } catch (error) {
        const status = error.statusCode || ({
          INVALID_USERNAME: 400, INVALID_EMAIL: 400,
          INVALID_DISPLAY_NAME: 400, PASSWORD_POLICY: 400,
          INVALID_CREDENTIALS: 401
        }[error.message] || (error.code === "23505" ? 409 : 500));
        const publicCode = status >= 500 ? "AUTH_SERVICE_ERROR" :
          (error.code === "23505" ? "ACCOUNT_ALREADY_EXISTS" : error.message);
        if (status >= 500) console.error("Authentication request failed:", error.message);
        return json(status, { error: publicCode });
      }
    }
    if (req.method === "GET" && pathname === "/world/zones") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      const zones = Object.entries(PUBLIC_ZONES).map(([id, zone]) => {
        const playerCount = rooms.get(id)?.size || 0;
        return {
          id, ...zone, playerCount,
          capacity: maxPlayersPerRoom,
          availableSlots: Math.max(0, maxPlayersPerRoom - playerCount)
        };
      });
      return res.end(JSON.stringify({ zones }));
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
      const spatial = roomSpatial.get(roomId);
      const leavingPlayer = room.get(ws.playerId);
      const affected = leavingPlayer
        ? spatialNearby(spatial, leavingPlayer, interestRadius) : new Set();
      spatialRemove(spatial, leavingPlayer);
      room.delete(ws.playerId);
      for (const id of affected) {
        const peer = room.get(id);
        if (peer && leavingPlayer && isWithinInterest(peer, leavingPlayer, interestRadius)) {
          send(peer.ws, { type: "player_left", playerId: ws.playerId });
        }
      }
      if (room.size === 0) {
        rooms.delete(roomId);
        roomSpatial.delete(roomId);
      }
    }
    ws.roomId = null;
    if (activePlayers.get(ws.playerId) === ws) activePlayers.delete(ws.playerId);
  }

  wss.on("connection", (ws, request) => {
    if (wss.clients.size > maxConnections) {
      send(ws, { type: "error", code: "SERVER_BUSY" });
      ws.close(1013, "Server busy");
      return;
    }
    ws.connectionId = crypto.randomUUID();
    console.info("[ws] connected", ws.connectionId, request.socket.remoteAddress || "unknown");
    ws.playerId = requireSession ? null : ws.connectionId;
    ws.session = null;
    ws.sessionToken = null;
    ws.lastSessionCheckAt = 0;
    ws.isAlive = true;
    ws.lastMoveAt = 0;
    ws.lastInputSequence = -1;
    ws.chatTimes = [];
    ws.on("pong", () => { ws.isAlive = true; });
    ws.on("close", (code, reason) => {
      console.info("[ws] closed", ws.connectionId, "code=" + code, reason.toString().slice(0, 120));
    });
    ws.on("error", (error) => console.error("[ws] error", ws.connectionId, error.message));
    send(ws, requireSession
      ? { type: "connected", connectionId: ws.connectionId, protocol: 1, authenticationRequired: true }
      : { type: "connected", playerId: ws.playerId, connectionId: ws.connectionId, protocol: 1 });

    ws.on("message", async (raw) => {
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
      if (requireSession && ws.session && (sessionRegistry || Date.now() - ws.lastSessionCheckAt >= 30000)) {
        const stillValid = authService
          ? await authService.authenticate(ws.sessionToken)
          : sessionRegistry.resolve(ws.sessionToken);
        ws.lastSessionCheckAt = Date.now();
        if (!stillValid) {
          leave(ws);
          ws.session = null;
          ws.sessionToken = null;
          send(ws, { type: "error", code: "INVALID_SESSION" });
          ws.close(1008, "Session expired or revoked");
          return;
        }
      }

      if (msg.type === "join") {
        if (requireSession) {
          const session = authService
            ? await authService.authenticate(msg.sessionToken)
            : sessionRegistry.resolve(msg.sessionToken);
          if (!session) {
            console.warn("[ws] join rejected", ws.connectionId, "INVALID_SESSION");
            return send(ws, { type: "error", code: "INVALID_SESSION" });
          }
          if (ws.playerId && ws.playerId !== session.playerId) {
            return send(ws, { type: "error", code: "SESSION_IDENTITY_CHANGED" });
          }
          ws.playerId = session.playerId;
          ws.session = { sessionId: session.sessionId, accountId: session.accountId,
            displayName: session.displayName, isOwner: session.isOwner === true };
          ws.sessionToken = msg.sessionToken;
          ws.lastSessionCheckAt = Date.now();
        }
        const roomId = cleanText(msg.zoneId || msg.room || "town", 40);
        const name = cleanText(msg.name || ws.session?.displayName || "Farmer", MAX_NAME_LENGTH) || "Farmer";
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

        // Load the canonical calendar before changing room membership. A failed
        // persistence read must not strand a player between zones.
        let worldClock = null;
        if (requireSession && options.store &&
            typeof options.store.getOrCreateWorldClock === "function") {
          try {
            const clock = await options.store.getOrCreateWorldClock(
              DEFAULT_WORLD_ID, INITIAL_WORLD_CALENDAR
            );
            if (!clock) throw new Error("WORLD_CLOCK_UNAVAILABLE");
            worldClock = {
              worldId: clock.world_id,
              calendar: clock.calendar_state,
              revision: Number(clock.revision),
              updatedAt: clock.updated_at
            };
          } catch (error) {
            console.error("World clock join snapshot failed:", error.message);
            return send(ws, { type: "error", code: "WORLD_CLOCK_UNAVAILABLE" });
          }
        }

        let cosmetics = { equipped_outfit: 0, equipped_hat: "none" };
        if (requireSession && options.store &&
            typeof options.store.getPlayerCosmetics === "function") {
          try {
            cosmetics = await options.store.getPlayerCosmetics(ws.playerId) || cosmetics;
          } catch (error) {
            console.error("Player cosmetics join snapshot failed:", error.message);
            return send(ws, { type: "error", code: "COSMETICS_UNAVAILABLE" });
          }
        }

        leave(ws);
        if (!rooms.has(roomId)) {
          rooms.set(roomId, new Map());
          roomSpatial.set(roomId, new Map());
        }
        const room = rooms.get(roomId);
        const spatial = roomSpatial.get(roomId);

        ws.roomId = roomId;
        ws.name = name;
        const player = { id: ws.playerId, name, x: 0, y: 0, direction: "down",
          outfit: cosmetics.equipped_outfit, hat: cosmetics.equipped_hat,
          isOwner: ws.session?.isOwner === true, ws };
        room.set(ws.playerId, player);
        spatialAdd(spatial, player, interestRadius);
        activePlayers.set(ws.playerId, ws);
        console.info("[ws] player joined", ws.connectionId, ws.playerId, roomId, name, "players=" + room.size);
        send(ws, { type: "joined", room: roomId, zoneId: roomId, zone: PUBLIC_ZONES[roomId], playerId: ws.playerId,
          players: roomSnapshot(room, player, interestRadius, spatial, interestRadius),
          ...(worldClock ? { worldClock } : {}) });
        for (const id of spatialNearby(spatial, player, interestRadius)) {
          if (id === ws.playerId) continue;
          const peer = room.get(id);
          if (peer && isWithinInterest(peer, player, interestRadius)) {
            send(peer.ws, {
              type: "player_joined", player: publicPlayer(player)
            });
          }
        }
        return;
      }

      if (msg.type === "cosmetics_refresh") {
        const room = rooms.get(ws.roomId);
        const player = room && room.get(ws.playerId);
        if (!player) return send(ws, { type: "error", code: "NOT_IN_ROOM" });
        if (!requireSession || !options.store ||
            typeof options.store.getPlayerCosmetics !== "function")
          return send(ws, { type: "error", code: "COSMETICS_NOT_CONFIGURED" });
        try {
          const cosmetics = await options.store.getPlayerCosmetics(ws.playerId);
          if (!cosmetics) return send(ws, { type: "error", code: "COSMETICS_UNAVAILABLE" });
          player.outfit = cosmetics.equipped_outfit;
          player.hat = cosmetics.equipped_hat;
          const spatial = roomSpatial.get(ws.roomId);
          for (const id of spatialNearby(spatial, player, interestRadius)) {
            if (id === ws.playerId) continue;
            const peer = room.get(id);
            if (peer && isWithinInterest(peer, player, interestRadius))
              send(peer.ws, { type: "player_cosmetics", player: publicPlayer(player) });
          }
          return send(ws, { type: "cosmetics_updated", outfit: player.outfit, hat: player.hat });
        } catch (error) {
          console.error("Cosmetics refresh failed:", error.message);
          return send(ws, { type: "error", code: "COSMETICS_UNAVAILABLE" });
        }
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
        const spatial = roomSpatial.get(ws.roomId);
        const candidates = spatialNearby(spatial, previousPosition, interestRadius);
        for (const id of spatialNearby(spatial, { x, y }, interestRadius)) candidates.add(id);
        ws.lastMoveAt = now;
        ws.lastInputSequence = inputSequence;
        spatialRemove(spatial, player);
        player.x = x;
        player.y = y;
        player.direction = ["up", "down", "left", "right"].includes(msg.direction)
          ? msg.direction : player.direction;
        spatialAdd(spatial, player, interestRadius);
        for (const id of candidates) {
          if (id === ws.playerId) continue;
          const peer = room.get(id);
          if (!peer) continue;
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

      if (msg.type === "global_chat") {
        if (!ws.playerId || !ws.name) {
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
        const packet = {
          type: "global_chat", playerId: ws.playerId,
          name: ws.name, text, at: now, scope: "global"
        };
        // Global chat deliberately crosses farm/town zone boundaries.
        // Only authenticated, joined players receive or can publish messages.
        for (const peer of wss.clients) {
          if (peer.playerId && peer.name) send(peer, packet);
        }
        return;
      }

      if (msg.type === "chat") {
        const room = rooms.get(ws.roomId);
        const player = room && room.get(ws.playerId);
        if (!player) {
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
        // Chat follows the same spatial interest boundary as avatar visibility.
        // This prevents distant parts of a large town zone from receiving every message.
        const spatial = roomSpatial.get(ws.roomId);
        for (const id of spatialNearby(spatial, player, interestRadius)) {
          const peer = room.get(id);
          if (peer && isWithinInterest(peer, player, interestRadius)) send(peer.ws, packet);
        }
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
  (async () => {
    let options = {};
    let pool = null;
    if (process.env.DATABASE_URL) {
      const { Pool } = require("pg");
      const { runMigrations } = require("./migrate");
      const { createPostgresStore } = require("./postgres-store");
      const { createAuthService } = require("./auth-service");
      pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ...(process.env.DATABASE_SSL === "1"
          ? { ssl: { rejectUnauthorized: true } }
          : {})
      });
      await runMigrations(pool);
      options.store = createPostgresStore(pool);
      options.authService = createAuthService(options.store);
      options.requireSession = true;
    } else {
      console.warn("DATABASE_URL is not configured: running unauthenticated browser prototype only.");
    }
    const app = createAppServer(options);
    app.server.listen(app.port, "0.0.0.0", () => {
      console.log(`HMBTN realtime server listening on :${app.port}`);
    });
    const shutdown = async () => {
      await app.close();
      if (pool) await pool.end();
      process.exit(0);
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  })().catch((error) => {
    console.error("HMBTN server startup failed:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { createAppServer, send, MAX_BUFFERED_BYTES, PUBLIC_ZONES };
