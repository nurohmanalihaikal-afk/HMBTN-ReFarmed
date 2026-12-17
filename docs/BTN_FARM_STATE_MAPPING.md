# Harvest Moon BTN farm-state mapping

Status: reverse-engineering map for the Android MMO bridge. Addresses below are guest PS1 RAM addresses documented by the existing runtime hooks; they are not host pointers. Do not copy a RAM block into a network save or assume undocumented bytes are safe to interpret.

## Canonical server snapshot v1

`server/src/farm-domain.js` defines the versioned transport/persistence shape:

- `calendar`: year, season (0–3), day (1–30).
- `farmName`, `money`, `buildings`.
- `fields`: exact eight-byte BTN field records encoded as 16 hexadecimal characters, keyed by farm/greenhouse grid coordinates. This preserves unknown bits instead of inventing crop fields.
- `animals`: stable animal identity, kind, affection and care/product state.
- `inventory`: separate backpack, tool chest, cabinet and fridge slots.

This is a normalized domain contract, not a claim that the Android runtime already exports these objects. The client must not be allowed to submit authoritative currency, crop growth or animal affection as trusted changes; the server will eventually accept intents and simulate/validate resulting state.

### Field record representation

Each field occupies exactly 8 bytes. The runtime confirms the main-farm grid is 45 columns × 25 rows at `0x80071DFC`; the standard greenhouse is 7 × 7 at `0x80074124`; greenhouse extension rows 7–18 are at `0x8009B9F0`; and wide-greenhouse rows 19–37 are at `0x8009C400`. The extension logic indexes the same 8-byte records row by row.

The current network representation is deliberately lossless:

```json
{
  "region": "greenhouse",
  "x": 2,
  "row": 9,
  "recordHex": "6701670100000000"
}
```

`recordHex` is an opaque byte-preserving value in guest-memory byte order (little-endian on this PS1 runtime), not a decoded crop description. The runtime's empty-field initializer writes halfword value 359 (bytes `67 01`) at offsets +0 and +2, then zero at +4, +5 and +6..+7. This does not prove the meaning of non-empty values. Do not decode seed, watering, growth, harvest or fertilizer fields until the game routines that write/read those bytes have been traced.

## Confirmed guest-memory sources

| Domain | Guest RAM / layout | Evidence in runtime |
|---|---|---|
| Calendar | `0x80070CF0`: halfwords year, season, day | `runtime/fridge.c` |
| Money | `0x80071A5C` | `runtime/fridge.c` |
| Farm name | `0x80070D18`, up to 14 game glyph halfwords | `runtime/friends.c` |
| Coop / kitchen / barn / big house | building/event flags 58–62 at `0x8006C870`; kitchen/big-house state at `0x80070D06`; barn `0x80070D08`; coop `0x80070D0A`; greenhouse `0x80070D0C` | `runtime/buildorder.c`, `runtime/farmmix.c` |
| Main farm fields | 45 × 25 records, 8 bytes each, base `0x80071DFC` | `runtime/greenhouse.c` |
| Standard greenhouse fields | 7 × 7 records, 8 bytes each, base `0x80074124` | `runtime/greenhouse.c` |
| Expanded greenhouse rows | rows 7–18 at `0x8009B9F0`; wide greenhouse rows at `0x8009C400` | `runtime/greenhouse.c` |
| Cows / sheep | 20 records × 184 bytes at `0x800749F4`; kind at +0, area +48, flags +52, position +56/+60/+64, sickness/pregnancy +174/+178, wool +180 | `runtime/marks.c` |
| Chickens | 10 records × 180 bytes at `0x800742EC`; kind at +0 | `runtime/marks.c` |
| Chicken feed boxes | 10 bytes at `0x8007130E` | `runtime/marks.c` |
| Dog / horse | records at `0x800759E4` / `0x80075AD4` | `runtime/marks.c` |
| Main fridge | 64 slots × 6 bytes at `0x80070D42`; extra 64 slots at `0x8009C000` | `runtime/fridge.c` |

## Mapping work still required before a native exporter

1. Decode the 8-byte field record semantics for main farm and greenhouse: tilled/seeded state, crop type, growth phase, watered state and any per-day flags. Confirm byte order and valid values against game routines and memory-card saves.
2. Decode the player's backpack, tool chest and cabinet layouts and item stack rules; the fridge layout is documented but not all other containers.
3. Decode animal kind IDs, affection/health/pregnancy/product state and stable identity rules. Array position alone is not a durable animal ID if the game compacts/reorders records.
4. Determine which fields are authoritative after day advancement, save/load and season changes. Do not infer crop growth from visual polygons.
5. Add a native read-only snapshot function at a safe frame boundary, copy values into a versioned C struct, and marshal through JNI. Never expose guest RAM pointers to Java or the network.
6. Compare exported snapshots against a real in-game diary save/load cycle, including the expanded greenhouse and additional fridge pages.

## Safety boundary

- Guest RAM offsets are build-specific. Bind the exporter to the exact runtime build ID and fail closed if it differs.
- Read snapshots only between frames at a known safe hook; do not race the emulated game thread.
- Never let a remote packet write arbitrary guest RAM. Apply server-authorized domain commands and translate accepted results into bounded runtime updates.
- Do not export copyrighted game assets or memory-card files as part of a server save. Only export the player's structured gameplay state.

## Native raw-field exporter

`runtime/farm_snapshot.c` now provides a bounded, read-only exporter for all 1,391 field records:

- 1,125 main-farm cells (45 × 25).
- 266 greenhouse cells (7 × 38), assembled from the standard 7 rows, extension rows 7–18, and wide rows 19–37.
- Each output item carries region, x, row, and the unchanged eight raw bytes.
- The caller must pass the exact 2 MiB RAM image belonging to the intended machine. The exporter does not read global `g_ram`, choose a machine, access JNI, or perform network I/O.

`runtime/tests/farm_snapshot_test.c` checks the three greenhouse base regions, coordinate boundaries, output capacity, and invalid arguments. The exporter is compiled by the Android wildcard build, but it is not yet connected to the game-frame hook or the Java network bridge. That connection must be made only after explicitly selecting the authoritative machine and copying the snapshot at a safe game-thread handoff; it must not run from an OkHttp callback.

The runtime hook `machine_farm_frame` now publishes this snapshot only when `g_machine == 0` and the probe path is inactive. In this runtime, the global `g_ram` is swapped to the active machine's RAM; machine 1 is the separate farmer-two simulation. The primary-only guard prevents farmer two from replacing the network-facing farm state. Publication and reads are protected by a mutex, so a future JNI consumer copies a stable buffer rather than reading live emulated RAM. The JNI/WebSocket transport is still a separate next integration step.
