# Self-hosting Sesión

The reference deployment targets Linux, Docker Compose, a shared filesystem and Cloudflare Access. Start with the fictional demo before attaching any storage.

## Compatibility

The scanner reads local SQLite files, including their live WAL sidecars. PostgreSQL, remote APIs and arbitrary provider schemas are not supported. Check the queries in [scan.py](../scan.py) against your versions after upgrades.

| Host path under CONFIG | Expected contents |
| --- | --- |
| radarr | radarr.db and MediaCover |
| sonarr | sonarr.db and MediaCover |
| jellyseerr/db | Seerr db.sqlite3 |
| jellyfin/data/data | jellyfin.db |
| qbittorrent/config/qBittorrent/BT_backup | .fastresume files |

STORE contains MediaServer/Movies, MediaServer/Series, Downloads/Movies and Downloads/Series. Radarr, Sonarr and Jellyfin must agree on library paths under /data/MediaServer. Adapt the host side of the mounts in compose.yaml for different layouts. If your internal paths differ, adapt the scanner and container paths together. All input directories must exist before starting Compose.

The scanner can read sensitive service configurations. Use trusted local sources, keep all inputs read-only and preserve the network isolation. Only the snapshot directory is writable by the scanner. Treat it as private. Never publish it, your environment or your databases.

## Build

Use Linux with a Debian Bookworm compatible Rust toolchain, Node.js 24 and Python 3.11+. The Dockerfile packages the compiled Linux binary and web bundle. Run these commands from the repository root.

```sh
npm ci
npm run build
cargo build --release --locked
cp target/release/sesion ./sesion
docker build -t sesion:local .
```

## Configure

Create a dedicated Cloudflare Access self-hosted application, allow only the intended identities and copy its audience tag. The server verifies the token signature, issuer, audience, expiry and presence of email. The allowlist belongs in Access. Use an existing external Docker network named proxy shared with your tunnel connector. Do not publish host ports.

Create a local .env using your own values.

```dotenv
CONFIG=/srv/example/config
STORE=/srv/example/storage
ISSUER=https://your-team.cloudflareaccess.com
AUD=replace-with-your-application-audience
```

The scanner defaults to UID and GID 1000. Match these to an unprivileged reader on your host. Give it write access to out and grant the web container UID 65534 read access there. Restrict host access to this project directory.

```sh
mkdir -p out
docker compose config -q
docker compose run --rm --no-deps scan python -I -B /scan.py --check
docker compose up -d
docker compose ps
```

If the check fails, fix the mounts, schema or read permissions first. Never enable writes to the databases. The web service needs outbound HTTPS for the issuer's public keys.

## Verify before routing traffic

From the proxy network, request http://sesion:8080/health and expect 204 after the first scan. Both / and /catalog.json must return 403 without a valid Access token. Health checks validate key availability and snapshot freshness, not the identity policy. Route the protected hostname to http://sesion:8080 only after those checks pass.

Test in a signed-out browser and then as an allowed user. A stale snapshot triggers an alert in the UI after ten minutes. The web client polls every 90 seconds. Avoid caching responses. Stop with `docker compose stop` and disable the route before retiring the service.
