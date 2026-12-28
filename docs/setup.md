# Self-hosting Sesión

The reference deployment targets Linux, Docker Compose, a shared filesystem and Cloudflare Access. Start with the fictional demo before attaching any storage.

## Compatibility

The scanner reads local SQLite files, including their live WAL sidecars. PostgreSQL and arbitrary provider schemas are not supported. Check the queries in [scan.py](../scan.py) against your versions after upgrades.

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

## Optional subtitle alignment

Sesión shows the Spanish and Chinese subtitles of each title and prefers Castilian over Latin American Spanish. Tracks inside the video count as in time. Subtitle files show as not checked unless a tool of yours reports on them.

Set `SUBTITLES` in .env to a directory that holds `subtitulos.json`. It is mounted read-only. Without it, Compose uses `./subs`, so create that directory before the first start. Each key is the subtitle path as the scanner sees it:

```json
{"/data/MediaServer/Movies/Example/Example.es.srt": {"sha256": "digest of the file", "aligned": true, "variant": "castilian"}}
```

`variant` is `castilian`, `latin` or `null`. An entry counts only while the digest matches, so a replaced file goes back to not checked.

```sh
mkdir -p out ipc subs
docker compose config -q
docker compose run --rm --no-deps scan python -I -B /scan.py --check
docker compose up -d
docker compose ps
```

If the check fails, fix the mounts, schema or read permissions first. Never enable writes to the databases. The web service needs outbound HTTPS for the issuer's public keys.

## Verify before routing traffic

From the proxy network, request http://sesion:8080/health and expect 204 after the first scan. Both / and /catalog.json must return 403 without a valid Access token. Health checks validate key availability and snapshot freshness, not the identity policy. Route the protected hostname to http://sesion:8080 only after those checks pass.

Test in a signed-out browser and then as an allowed user. A stale snapshot triggers an alert in the UI after ten minutes. The web client polls every 90 seconds. Avoid caching responses. Stop with `docker compose stop` and disable the route before retiring the service.

## Optional cleanup

**Permanent deletion.** Every identity admitted by Access can remove a whole movie or all seasons of a series. Restrict Access first. Back up your library and service databases. Test on a disposable stack with the same paths before using real media.

The worker uses the same providers and storage as the scanner. All media mounts stay read-only. The worker reads API keys from the mounted Radarr and Sonarr config.xml files and jellyseerr/settings.json. Keep these files private. Use a trusted isolated Docker network because the provider APIs use HTTP. Do not expose the worker or the socket.

The reference layout requires qBittorrent Web API v2 already available to the worker on loopback in a shared network namespace. If authentication is required there, keep cleanup off. Do not weaken authentication. Set MEDIA_CONTAINER to the container owning that namespace. Set the other hosts to names reachable from that namespace (ports 7878, 8989 and 5055 respectively). Use 127.0.0.1 for services sharing it. Use categories radarr and sonarr. The worker expects complete torrents directly under /data/Downloads/Movies or /data/Downloads/Series and one folder per title directly under its library root. Ambiguous links, unsupported extras or changed plans block cleanup.

Add these settings to .env, replacing the example origin with the exact HTTPS origin without a trailing slash.

```dotenv
PUBLIC_ORIGIN=https://media.example.org
MEDIA_CONTAINER=qbittorrent
QB_PORT=8080
RADARR_HOST=radarr
SONARR_HOST=sonarr
SEERR_HOST=seerr
COMPOSE_PROFILES=cleanup
ALLOW_DELETE=true
```

With the default container IDs, prepare dedicated directories and run the inspection before restarting. The inspection reads provider data and prints title identifiers and counts. Investigate any errors before continuing.

```sh
sudo install -d -o 1000 -g 65534 -m 0750 ipc state
docker compose config -q
docker compose run --rm --no-deps action python -I -B /worker.py --check
docker compose up -d
```

Choose **Borrar**, review the scope, wait five seconds and press **Confirmar**. The worker checks identity, expiry and the plan again. It removes matched torrents and their data first, then the library entry and files through Radarr or Sonarr, then matching Seerr requests. Jellyfin updates independently. A zero torrent count does not rule out unrelated copies. After a verified deletion, the title leaves the shelf when its sheet closes. The client then requests the refreshed snapshot every second for up to 15 seconds before returning to normal polling. **Hacer hueco** repeats the same check, wait and confirmation for each selected title, one at a time, and stops at the first difference or error.

If an operation stops midway, inspect the private state/jobs log and all providers before retrying. There is no automatic rollback. Recreate action if the network owner is replaced. To disable cleanup, stop action, remove the cleanup settings and run docker compose up -d again.
