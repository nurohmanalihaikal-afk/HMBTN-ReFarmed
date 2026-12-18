# Free-hosting deployment pilot (no payment card)

This is a **pilot checklist**, not a production deployment claim. Do not migrate real player accounts until the hosted service passes the acceptance tests below.

## Candidate stack

- Node.js persistent server: Enzonic generic Node.js server. Its current product pages describe a 512 MB / 50% CPU free tier and persistent WebSocket-capable processes, but free capacity may be waitlisted and product pages also describe weekly check-in for some free Node.js offerings. Confirm the exact plan shown in the account before relying on it.
- PostgreSQL: Neon Free. Use a pooled connection string and TLS. Free compute scales to zero after inactivity and wakes on demand; this can add first-request latency. The free allowance is limited, so monitor compute and egress.

Official plan references:
- https://enzonic.com/g/nodejs-generic
- https://enzonic.com/nodejs
- https://neon.com/pricing

## Create the database

1. Create a Neon account and a PostgreSQL project on the Free plan.
2. Create a database for the HMBTN pilot.
3. Copy the **pooled** connection string. Keep it private.
4. Do not commit the connection string to GitHub or paste it into public issues.

## Create the Node.js server

Create a Node.js generic server and connect the repository/branch `android-port-from-main`, or upload the `server/` directory if Git deployment is unavailable.

Configure:
- Runtime: Node.js 22
- Repository root: the repository root (not the `server/` subfolder).
- The root `package.json` is the deployment manifest and installs `pg` and `ws`; it was added specifically for this hosting setup.
- Main file in Enzonic: `server/src/index.js` (as selected in the server wizard).
- Do not set the working directory to `server/` when using the root manifest.
- Port: use the port assigned by the host (the application already reads `process.env.PORT` and binds to `0.0.0.0`).
- Environment variables:
  - `DATABASE_URL`: Neon pooled PostgreSQL connection string
  - `DATABASE_SSL`: `1`
  - `NODE_ENV`: `production`
  - `MAX_PLAYERS_PER_ROOM`: `32` (pilot admission cap; not a capacity guarantee)
  - `MAX_ROOMS`: `32`
  - `MAX_CONNECTIONS`: `100`

The server runs the numbered PostgreSQL migrations at startup when `DATABASE_URL` is configured. Startup must fail visibly if migrations fail. Never put secrets in source files.

## Acceptance tests before changing the Android URL

1. Open the hosted `/health` URL. Expect HTTP 200 and JSON with `ok: true`.
2. Open `/world/zones`. Expect the registered public-zone list.
3. Register a disposable test account and log in. Confirm login returns a token.
4. Connect two separate clients over secure WebSocket (WSS), authenticate and join the same zone.
5. Send global chat from client A; confirm client B receives exactly one matching message.
6. Join different zones and repeat the global-chat test.
7. Restart the app process. Confirm accounts still log in (PostgreSQL persistence) and that live room membership is correctly re-established after reconnect.
8. Test cold-start behavior after the Neon database has been idle.
9. Check host memory/CPU limits and observe logs for at least 24 hours.

Only after all tests pass should the Android app's server URL be changed to the hosted HTTPS/WSS origin and a new APK be built.

## Important limitations

- The current realtime rooms and online presence are in-memory. A process restart drops active connections; clients must reconnect and rejoin.
- The project README explicitly describes this as an early single-process prototype, not a production MMO. This pilot does not establish support for large populations.
- Do not use the Codespaces URL as a permanent production endpoint.
- No game disc image, PAK, database credentials, account tokens, or player passwords belong in this deployment bundle.
- Do not migrate production/player accounts until a verified backup and restore path exists.
