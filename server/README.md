# HMBTN Online Server (prototype)

This is the first runnable networking milestone, separate from the Android game process.

## Run locally or in a cloud workspace

```sh
cd server
npm install
npm start
```

Set `PORT` if the host requires another port. The browser test client is served at `/`; the HTTP health endpoint is `/health`; the realtime endpoint is WebSocket on the same port.

## WebSocket protocol

Connect to `ws://HOST:8080` (use `wss://` behind a TLS reverse proxy in deployment).

1. Server sends `{ "type":"connected", "playerId":"..." }`.
2. Join a room: `{ "type":"join", "room":"town", "name":"Farmer" }`.
3. Move: `{ "type":"move", "x":12, "y":8, "direction":"right" }`.
4. Chat: `{ "type":"chat", "text":"Hello!" }`.
5. Keepalive: `{ "type":"ping", "at":123 }`.

Events include `joined`, `player_joined`, `player_left`, `player_moved`, `chat`, and `error`.

## Browser test client\n\nOpen the server root URL on two phones, enter the same room name, and press **Masuk**. The test page demonstrates room presence, movement synchronization, and chat over WebSocket. It is a networking test harness only; it does not control the Android game or display avatars inside the BTN scene.\n\n## Current limitations

- Prototype only: in-memory rooms, no accounts, database, durable saves, moderation, TLS termination or anti-cheat.
- Coordinates are generic test-room coordinates. They are not yet mapped to Harvest Moon scene coordinates.
- This server does not yet connect to the Android APK or render remote avatars inside the game.
- Capacity is deliberately capped per room; do not advertise MMO-scale capacity without load tests.

Next: deploy behind HTTPS/WSS, add authentication and persistence, then implement the Android WebSocket client and in-game remote-avatar rendering.
