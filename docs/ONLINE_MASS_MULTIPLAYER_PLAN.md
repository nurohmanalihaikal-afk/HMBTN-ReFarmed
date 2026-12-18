# Locked Online MMO Plan — Harvest Moon BTN ReFarmed

Last updated: 2026-12-17

## Non-negotiable product goal
Build an Android-first online Harvest Moon world where **hundreds and ultimately thousands of real players can be online concurrently**, gather together in a lively shared Mineral Town, meet and interact in real time, attend festivals/events, and maintain their own persistent farms. This is an MMO-scale target, not a two-player co-op game and not a small 2–10-player room game.

The town must feel populated by real players, not merely computer-controlled NPCs. Hybrid NPCs may fill roles and keep the world active, but real-player presence and interaction are central.

## Locked world design
- **Shared global world and calendar/time:** players share the same world timeline and seasonal/event calendar.
- **Busy shared Mineral Town:** public gathering areas include the town square/town hall, restaurant, clinic, library, neighbors' areas, blacksmith, beach and festival spaces. Players can gather, see each other, chat, and interact.
- **Private farms:** every player owns an independent persistent farm. Farm visits are disabled; no other player can read or enter another player's farm. Do not add visitor/editor grants unless the user explicitly changes this locked decision.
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
- The server now has PostgreSQL migrations and a persistence layer; account registration/login uses scrypt password hashes and durable hashed bearer sessions.
- Authenticated WebSocket joins derive stable player identity from the session.
- Private farms support durable JSON saves with optimistic revisions and checksummed save history. Foreign-farm reads and visitor/editor grants are disabled; private-farm isolation is enforced at the API.
- The realtime zone/presence/movement/chat layer still runs in a single process with in-memory rooms.
- The backend is not yet connected to the Android game runtime. No production PostgreSQL deployment, public MMO deployment, backup/restore drill or hundreds/thousands concurrency has been demonstrated.
- The upstream ReFarmed TCP co-op is host/guest for two players; it is not the intended online architecture.

## Agreed development sequence
The offline phase has been accepted by the user; do not block MMO work on repeating it.
1. Complete Android account registration/login and secure WSS client integration.
2. Decode the BTN eight-byte field records and remaining farm data, implement a safe native snapshot exporter, and verify lossless save/load round trips.
3. Implement authoritative farm simulation, save/reconnect recovery, and permission-aware visitor/editor actions.
4. Implement shared global calendar/time and authoritative public town-zone instances. The server directory now contains the eight agreed public areas: plaza/town hall, restaurant/inn, clinic, library, blacksmith/craftspeople, beach, residents' houses and festival grounds. BTN scene/map-ID calibration is still required before Android movement can safely select a zone.
5. Integrate remote player avatars, movement, presence, chat and interactions into actual BTN scenes.
6. Add hybrid NPCs, town services, social systems, festivals and shared events.
7. Separate gateway, zone simulation and persistence; add distributed sessions/rate limits, backups, monitoring and recovery.
8. Run real-PostgreSQL integration, backup/restore and staged load tests. Scale toward hundreds then thousands only as measured results support it.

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
