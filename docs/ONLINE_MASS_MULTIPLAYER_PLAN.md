# Locked Online MMO Plan — Harvest Moon BTN ReFarmed

Last updated: 2026-12-17

## Non-negotiable product goal
Build an Android-first online Harvest Moon world where **hundreds and ultimately thousands of real players can be online concurrently**, gather together in a lively shared Mineral Town, meet and interact in real time, attend festivals/events, and maintain their own persistent farms. This is an MMO-scale target, not a two-player co-op game and not a small 2–10-player room game.

The town must feel populated by real players, not merely computer-controlled NPCs. Hybrid NPCs may fill roles and keep the world active, but real-player presence and interaction are central.

## Locked world design
- **Shared global world and calendar/time:** players share the same world timeline and seasonal/event calendar.
- **Busy shared Mineral Town:** public gathering areas include the town square/town hall, restaurant, clinic, library, neighbors' areas, blacksmith, beach and festival spaces. Players can gather, see each other, chat, and interact.
- **Private farms:** every player owns an independent persistent farm. Other players cannot enter without permission/invitation. Farm visits and co-op activities are supported when allowed.
- **Real-player interactions:** presence, movement, chat, social interactions, shared activities and festivals must involve actual connected players.
- **Hybrid population:** retain suitable NPCs for town roles and ambience, alongside real players.
- **Mobile-first:** Android is the first supported client. iOS and PC can be considered later, not before the Android MMO foundation.

## Scale and architecture constraints
The design target is hundreds and potentially thousands of concurrent players across the global world. Do not put all players into one unbounded simulation process or one giant room. Achieve scale through:
- horizontal server scaling;
- multiple town zones/instances or spatial shards;
- interest management / proximity-based replication so each client receives nearby relevant player updates rather than every world event;
- authoritative server validation for movement, interactions, inventory, currency and persistent state;
- shared global services for identity, calendar, chat/social state and persistence;
- regional deployment, monitoring, backups and recovery.

The world should feel globally shared while the realtime simulation is distributed behind the scenes. Players in a crowded public place should be able to encounter many other real players; zone/instance capacity and transitions must be designed and load-tested rather than guessed. Avoid arbitrary low caps as the final product target.

## Existing technical baseline — do not misrepresent
- `server/` currently contains only an early Node.js + WebSocket browser test prototype with in-memory rooms, basic presence/movement/chat.
- That prototype is not connected to the Android APK, has no durable accounts/world persistence, and is not an MMO server.
- The upstream ReFarmed TCP co-op is host/guest for two players; it is not the intended online architecture.
- No public MMO server has been deployed yet. No hundreds/thousands concurrency has been demonstrated.

## Agreed development sequence
1. Cloud development setup and repository audit.
2. Understand and preserve the ReFarmed game/runtime before modifying it.
3. Complete Android native foundation and device controls/display.
4. Design and implement backend identity/accounts, player profiles, persistent state and the shared global calendar/time.
5. Integrate realtime multiplayer into the actual Android game runtime.
6. Implement shared Mineral Town with real-player presence, movement, proximity visibility, chat and interactions.
7. Implement independent private farms, permissions, visits and persistence.
8. Add hybrid NPCs, town services, social systems and real-player interactions.
9. Add festivals and shared global events.
10. Scale horizontally with zones/shards, interest management, regional deployment, load tests and operations until hundreds then thousands concurrent are supported by measurements.

## Acceptance milestones
- Android clients on separate networks can authenticate to the same public service.
- Players can gather in the same shared town area and see/interact with each other inside the BTN game scene.
- Private farms remain isolated unless access is granted.
- Global calendar/time and events remain consistent across zones.
- Reconnects do not corrupt player/farm state.
- Load tests demonstrate measured concurrent capacity at successive milestones (hundreds, then thousands); never advertise untested capacity.

## Security and content handling
- Server-authoritative validation for player movement, item transfers, currency, farm edits and interactions.
- Rate limits, moderation, reporting, mute/block and abuse protection.
- Never commit or publicly distribute disc images, generated copyrighted game source, user game data packs or APKs containing proprietary game data.
