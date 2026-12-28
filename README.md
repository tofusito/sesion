<div align="center">

# Sesión

**A mobile-first dashboard for self-hosted movies and TV.**

See what fills the disk, browse movies and series on their own shelves and review the files, downloads and requests behind a title before removing it. Pick several titles to make room in one reviewed pass. Disk space updates after a fresh scan.

[Try the demo](#try-the-demo) · [Self-host](docs/setup.md) · [MIT](LICENSE)

</div>

![Sesión dashboard with twelve fictional movies and three series](docs/desktop.png)

## Try the demo

Use Node.js 24 with npm and Python 3.11+. The Spanish interface runs locally with fifteen original demo posters and synthetic data. No accounts or media server required.

```sh
git clone https://github.com/tofusito/sesion.git
cd sesion
npm ci
npm run build
npm run demo
```

Open [localhost](http://127.0.0.1:8798), open **Marea** and choose **Simular borrado**. Wait five seconds and click **Confirmar**. To remove several titles, tap **Hacer hueco**, pick them and choose **Revisar**. Only the fictional catalog changes. Restart the demo to reset it.

The phone walkthrough in [demo/flow_test.py](demo/flow_test.py) needs Python Playwright and a freshly started demo on port 8798. It also rewrites the screenshots in `docs/`.

```sh
python3 demo/flow_test.py
```

## Why size can be misleading

A season can occupy 86 GB in your library and still free almost nothing when removed. A torrent client may have another hard link to each file. Sesión checks the device and inode of downloads against the library so you can see which files have another name on disk.

<p align="center">
<img src="docs/mobile.png" width="32%" alt="Phone view with the disk bar and the movie and series shelves">
<img src="docs/detail.png" width="32%" alt="Title sheet tinted by its poster, showing how much it takes">
<img src="docs/room.png" width="32%" alt="Review of two titles before removing them">
</p>

| Source | What you can check |
| --- | --- |
| Radarr and Sonarr | Artwork, registered files, missing paths and size |
| qBittorrent | Download IDs matched against local resume files |
| Seerr | Request count by external movie or series ID |
| Jellyfin | Files found at the same library path and the subtitle tracks inside them |
| Subtitle files | Spanish and Chinese next to each video, with an optional [alignment report](docs/setup.md#optional-subtitle-alignment) |

**Read-only by default.** [Enable cleanup](docs/setup.md#optional-cleanup) to remove a movie or an entire series, its matched torrents and data, and associated Seerr requests. Every allowed user can delete. Confirmation is manual after five seconds. A failed operation can leave partial changes.

**Several titles.** Hacer hueco checks each title, shows the combined scope and asks once. It then removes them one at a time, checks again that each scope matches what you reviewed and stops at the first difference or error. It never retries a confirmation.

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

React, TypeScript, Vite, Tailwind and Motion power the UI. Type is [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) (SIL Open Font License 1.1), self-hosted from the build. The demo uses a loopback server and never opens real databases. The [deployment guide](docs/setup.md) covers the separate Rust service, network isolation and schema requirements.

Original source and fictional demo artwork are MIT licensed. Third-party dependencies retain their own licenses. No real library or provider artwork is included.
