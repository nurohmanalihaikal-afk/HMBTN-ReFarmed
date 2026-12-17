# MMO Backend Domain Model and Scaling Contract

Status: architecture contract for implementation; not a claim that persistence, authentication or sharding is already deployed.

This document turns the locked MMO product plan into boundaries that the Android client, realtime gateway and future persistence services must preserve.

## 1. Identity is not a connection

- `account_id`: stable authenticated owner identity.
- `player_id`: stable in-game farmer/profile identity; never accepted from an unauthenticated client as proof of ownership.
- `session_id`: short-lived authenticated login session, revocable independently of the account.
- `connection_id`: ephemeral WebSocket connection identity; replaced on reconnect.
- `zone_id`: current realtime simulation partition, not a permanent player identity.

A reconnect creates a new connection/session transport while resolving the same authorized player profile. A socket UUID must never become the durable farmer ID.

## 2. Durable ownership boundaries

Logical records (database technology is deliberately not selected yet):

| Record | Key | Ownership / invariants |
|---|---|---|
| Account | account_id | Authentication, credential hashes/provider links, account status |
| PlayerProfile | player_id | Exactly one account owner; display name and progression metadata |
| PrivateFarm | farm_id | Exactly one player owner; independent save/version |
| FarmAccess | farm_id + grantee_player_id | Explicit permission, role, expiry/revocation |
| Inventory | player_id + container_id | Item quantities and slot constraints validated by server |
| Wallet | player_id | Currency balance; all changes ledgered |
| WorldClock | world_id | One authoritative shared calendar/time source |
| WorldEvent | world_id + event_id | Festival schedule, phase and authoritative outcomes |
| SocialEdge | owner_player_id + target_player_id | Friend/block relationship and privacy settings |
| SaveRevision | owner_id + revision | Versioned durable snapshot and recovery metadata |

The client sends an intent, not a replacement copy of authoritative inventory, wallet or farm state. Server transactions validate ownership, constraints and expected revision before committing changes. Currency and item transfers must be atomic and auditable.

### Private-farm snapshot boundary

The current version-1 snapshot preserves BTN field records as eight raw guest-memory bytes (16 hexadecimal characters) with explicit farm/greenhouse grid coordinates. Main-farm bounds are 45 × 25; greenhouse bounds are 7 × 38, including documented expansion rows. This is intentionally lossless while the non-empty field bit layout is still being traced. Do not treat the raw record as a trusted gameplay command or infer seed/growth/watering semantics from it. The server validates encoding, bounds, uniqueness and revision, but authoritative crop simulation still requires decoded game rules and a server-owned command model. The source map is in `docs/BTN_FARM_STATE_MAPPING.md`.

## 3. Shared world vs private farm

- Mineral Town is a shared logical world. Its realtime simulation is divided into zones/instances behind the service boundary.
- A player can be present in one realtime zone at a time per active farmer session.
- A private farm is a separately persisted domain, loaded only after the server confirms ownership or a valid FarmAccess grant.
- Visiting another farm is an authorization transition, not a client-selected farm ID with unrestricted read/write access.
- Global calendar and festival state are shared services; zone processes consume the same authoritative world/event revisions.
- NPC simulation is server-owned where it affects shared outcomes. Client-only cosmetic ambience cannot grant items or currency.

## 4. Realtime protocol envelope

Every client command and server event uses a versioned envelope. Protocol v1 prototype currently enforces `protocol: 1`; the following fields are the target contract, not all implemented yet:

```json
{
  "protocol": 1,
  "type": "player.move",
  "requestId": "client-generated-unique-id",
  "sessionToken": "short-lived-secret",
  "zoneId": "mineral-town/plaza/instance-01",
  "payload": {
    "inputSequence": 1842,
    "x": 120,
    "y": 88,
    "facing": "east"
  }
}
```

Rules:
- The server derives account/player identity from the authenticated session, never from a client-supplied player ID.
- Request IDs support safe deduplication of retried commands.
- Input sequence numbers help reject stale/replayed movement intents.
- Zone membership and farm permissions are checked server-side on every transition/action.
- Server events carry authoritative revisions/sequences so clients can discard stale updates.
- Chat, movement, interactions and persistence commands have separate validation/rate limits.
- Secrets and credentials must never be logged or echoed in error responses.

## 5. Scale model for viral growth

Do not create one global WebSocket broadcast room. Use separate responsibilities:

1. **Edge / realtime gateway** — TLS termination, connection limits, authentication handoff, heartbeat, rate limits and routing.
2. **Zone workers** — authoritative simulation for a bounded town/festival/farm-visit zone.
3. **Interest management** — spatial cells or AOI subscriptions; publish movement only to nearby relevant connections, with explicit enter/leave snapshots.
4. **Account and persistence services** — durable profiles, farms, inventory, wallet, permissions and save revisions.
5. **Global world services** — calendar, festivals, social graph and global announcements.
6. **Operations** — metrics, tracing, structured logs, backups, restore drills and abuse response.

Horizontal scale comes from adding gateway and zone-worker capacity, not increasing one room's maximum indefinitely. A crowded festival may be split into coordinated instances while preserving a shared event state and intentional ways for friends/groups to meet.

## 6. Capacity gates

No capacity claim is valid until measured with representative clients and realistic message rates. Load tests must report:
- concurrent authenticated sockets and active farmers;
- movement/event messages per second and fan-out per zone;
- p50/p95/p99 event latency;
- CPU, memory, network egress and queue depth per worker;
- reconnect storms, dropped connections and backpressure behavior;
- database write latency, transaction conflicts and recovery after worker restart.

Progression: 25 -> 50 -> 100 -> 500 -> 1,000 -> several thousand concurrent users. At each gate, test normal town traffic, concentrated festival traffic, reconnect spikes and persistence under load. Scale horizontally or split hot zones before raising a cap.

## 7. Implementation order

1. Keep the current in-memory WebSocket service as a protocol test harness only.
2. Implement server-issued authenticated sessions and stable player profiles.
3. Implement persistent private-farm ownership/access and versioned saves.
4. Add server-authoritative zone membership and proximity replication.
5. Add Android WebSocket/JNI bridge and render remote farmers in actual BTN scenes.
6. Add global calendar/festivals, social systems and durable item/economy transactions.
7. Add horizontal deployment, observability, abuse controls and measured load gates.

Do not ship public account registration, economy or player-to-player trading until authentication, persistence, authorization, rate limits and recovery tests exist.
