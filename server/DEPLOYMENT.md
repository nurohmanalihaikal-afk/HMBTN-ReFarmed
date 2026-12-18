# Deploying the realtime server

This repository contains an experimental single-process realtime server. Container support makes it deployable; it does **not** make it a production-scale MMO.

## Required services

- A managed PostgreSQL database reachable from the application.
- A container host that supports persistent environment variables and WebSocket upgrades.
- A public HTTPS endpoint. Android connects to the corresponding WSS endpoint.

## Build and run locally

From the repository root:

```sh
docker build -t hmbtn-server ./server
docker run --rm -p 8080:8080 \
  -e PORT=8080 \
  -e DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/DBNAME' \
  hmbtn-server
```

The service listens on `0.0.0.0`, uses `PORT` (default 8080 in the container), and exposes `GET /health`. The same listener serves HTTP and WebSocket traffic.

## Required deployment configuration

Set these environment variables in the hosting provider's service settings:

- `PORT`: use the port assigned by the host (usually injected automatically).
- `DATABASE_URL`: PostgreSQL connection URI. This is required for account registration/login and durable sessions. Without it, only the unauthenticated browser prototype starts.
- `DATABASE_SSL`: set to `1` only when the database provider requires TLS and its certificate chain is trusted by the Node.js runtime. The current implementation verifies certificates; do not disable certificate verification to work around a TLS error.

At startup, when `DATABASE_URL` exists, the server runs the checked-in SQL migrations before accepting traffic. Use a dedicated database and take a backup before deploying schema changes. Do not commit credentials or put them in image build arguments.

Configure the host's health check as `GET /health`. Enable WebSocket support and route both HTTPS and WSS to the same service. Use the provider's assigned public HTTPS hostname as the Android account server URL; the Android client derives WSS from that HTTPS base URL.

## Important limitations

- No cloud host or database is provisioned by this repository. An operator must create them and supply secrets.
- No public endpoint is configured in the Android app. Do not enter a placeholder URL and expect login to work.
- Live rooms and presence are process-local. A restart loses live room state; multiple replicas do not share presence or sessions for realtime rooms.
- Rate limits are process-local. Production needs shared rate limiting, monitoring, backup/restore drills, PostgreSQL integration tests, and a security review.
- The current container installs the declared npm dependency ranges at build time because this repository does not include a package lockfile. Add and commit a reviewed lockfile before treating builds as reproducible.
- The container and health endpoint are deployment scaffolding, not evidence of load capacity or a finished MMO.
