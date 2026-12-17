<div align="center">

# Sesión

**A mobile-first dashboard for self-hosted movies and TV.**

Browse movies and series on separate shelves. Review the files, downloads and requests behind a title before removing it. Counts update immediately and disk space refreshes after a fresh scan.

[Try the demo](#try-the-demo) · [Self-host](docs/setup.md) · [MIT](LICENSE)

</div>

![Sesión dashboard with twelve fictional titles](docs/desktop.png)

## Try the demo

Use Node.js 24 with npm and Python 3.11+. The Spanish interface runs locally with twelve original demo posters and synthetic data. No accounts or media server required.

```sh
git clone https://github.com/tofusito/sesion.git
cd sesion
npm ci
npm run build
npm run demo
```

Open [localhost](http://127.0.0.1:8798), choose **Series → Marea → Simular borrado**. Wait five seconds and click **Confirmar**. Only the fictional catalog changes. Restart the demo to reset it.

## Why size can be misleading

A season can occupy 86 GB in your library and still free almost nothing when removed. A torrent client may have another hard link to each file. Sesión checks the device and inode of downloads against the library so you can see which files have another name on disk.

<p align="center">
<img src="docs/mobile.png" width="32%" alt="Mobile library, sorted by size">
<img src="docs/detail.png" width="32%" alt="Season with eight linked files in the read-only simulation">
</p>

| Source | What you can check |
| --- | --- |
| Radarr and Sonarr | Artwork, registered files, missing paths and size |
| qBittorrent | Download IDs matched against local resume files |
| Seerr | Request count by external movie or series ID |
| Jellyfin | Files found at the same library path |

**Read-only by default.** [Enable cleanup](docs/setup.md#optional-cleanup) to remove a movie or an entire series, its matched torrents and data, and associated Seerr requests. Every allowed user can delete. Confirmation is manual after five seconds. A failed operation can leave partial changes.

## How it works

```mermaid
flowchart LR
  A[Local SQLite files and media] -->|Read only| B[Offline Python scanner]
  B -->|Every 3 min or after cleanup| C[Catalog]
  C -->|Read only| D[Rust + Axum]
  E[Phone or desktop] --> F[Cloudflare Access]
  F -->|Signed identity| D
  D -->|Optional Unix socket| G[Cleanup worker]
  G -->|Provider APIs| H[qBittorrent, Radarr or Sonarr, Seerr]
  G -->|Refresh| B
```

React, TypeScript, Vite, Tailwind and Motion power the UI. The demo uses a loopback server and never opens real databases. The [deployment guide](docs/setup.md) covers the separate Rust service, network isolation and schema requirements.

Original source and fictional demo artwork are MIT licensed. Third-party dependencies retain their own licenses. No real library or provider artwork is included.
