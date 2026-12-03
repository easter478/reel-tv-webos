# Reel TV (LG webOS) — IPTV player

IPTV-only version of Reel for LG webOS TVs. Live TV by region, Movies, Series, Favorites, TV guide, and a **QR code so a phone can add the playlist** (type the M3U link or Xtream login on the phone, it appears on the TV). No accounts, no cloud: the phone talks straight to the TV over home Wi-Fi.

## Screenshots

| Home | Live TV |
|---|---|
| ![Home](screenshots/home.png) | ![Live TV](screenshots/live-tv.png) |
| **Movies** | **Side panel** |
| ![Movies](screenshots/movies.png) | ![Side panel](screenshots/side-panel.png) |

## What it does

- **Add playlists**: M3U / M3U8 link (+ optional XMLTV guide link), Xtream Codes (server, username, password), Stalker/MAG portal (portal + MAC). An M3U link of the form `…/get.php?username=…&password=…` is turned into an Xtream account automatically (gets movie/series details).
- **QR / phone page**: Add playlist (and the first-run Welcome screen) shows a QR code → `http://<TV-IP>:8686/add?t=<code>[&type=xtream|stalker]`. The page is served by the TV itself. One playlist per code, code valid 15 min. The phone must be on the same network.
- **Live TV** (TiviMate-style 3 columns): Regions & groups (regions worked out from group names like `UK |`, `[DE]`, `US:`, `VOD | IN -`, `INDIA …`), channel list with now-playing + progress, live **preview** of the focused channel with Now/Next. **TV guide** grid (yellow button) with now-line, ◀▶ moves time.
- **Movies / Series**: categories + poster grid, sort by Recently added / A–Z / Rating / Year. Xtream: plot, cast, director, backdrop (`get_vod_info`), seasons/episodes (`get_series_info`). M3U shows are grouped from `S01E02` titles.
- **Side panel on the right** for anything you open (channel, movie, show, playlist, Add playlist).
- **Favorites** (red button anywhere), **Recently watched**, **Continue watching** (resume position for movies/episodes, next episode plays by itself).
- **Search** (green button) over channels, movies, series.
- **Themes**: Cinema (Reel dark/rose), Liquid Glass (frosted over 5 wallpapers), OLED Black (amber), Daylight. Settings → Look.
- **Remote**: arrows/OK/Back, colour buttons (red = favorite, green = search, yellow = TV guide, blue = next playlist), CH+/CH− = page / zap, ▶ ⏸ ⏹ ⏪ ⏩ in the player. Magic Remote pointer and wheel work too.

## Technologies

- **App** (`app/`): plain HTML/CSS/JavaScript, no frameworks, no libraries. Targets webOS 22+ (Chromium 87+), so no `?.`/`??`/`aspect-ratio`. 1920×1080 stage scaled to the screen.
  - `js/core.js` — icons, helpers, `Bridge` (talks to the helper service), `Store` (IndexedDB, everything **AES-GCM encrypted** with a non-extractable WebCrypto key made on the TV — playlist logins never sit in plain storage), `Prefs` (theme, favorites, resume — no logins).
  - `js/sources.js` — M3U parser (EXTINF attrs, EXTGRP, EXTVLCOPT, `|User-Agent=` suffix, relative links, live/movie/series classification, region detection), Xtream client (`player_api.php`), Stalker client (handshake → token, genres, all channels, `create_link`), one `Sources.load()` shape for all three.
  - `js/ui.js` — remote-control focus engine: `Buttons` (spatial navigation between `[data-f]` elements), `VList`/`VGrid` (virtual lists/grids that only draw visible rows, so 50k-channel lists stay fast).
  - `js/app.js` — screens, side panel, player (one `<video>`: small preview in Live TV, full screen otherwise; Xtream live tries `.m3u8` then `.ts`), phone pairing, keys.
  - `js/qr.js` — own QR encoder (byte mode, level M, versions 1–15). Checked by decoding with macOS's CoreImage QR detector (`tools/test/qr-check.swift`).
- **Helper service** (`service/`): webOS JS service (Node, no npm packages). `service.js` registers `luna://com.reeltv.app.service/start` and keeps itself alive; `server.js` is an HTTP server on port 8686 (next free port if busy):
  - phone side: `GET /add?t=CODE` (phone page `phone.html`), `POST /api/submit?t=CODE`;
  - app side (**127.0.0.1 only**, so the TV can't be used as a proxy by other devices): `/api/info`, `POST /api/pair`, `/api/events` (long-poll for phone submissions), `/proxy?u=` (fetch playlists/APIs without CORS limits, follows redirects, unzips), `POST /api/epg` (streams a big XMLTV guide, keeps only the playlist's channels and −3 h…+14 h).
- **Packaging**: `tools/package-ipk.py` builds `dist/com.reeltv.app_<ver>_all.ipk` directly (ar + tar.gz, same layout as LG's `ares-package`), no LG CLI needed.

## Build

```bash
python3 tools/package-ipk.py
```
Icons: `tools/node/bin/node tools/make-icons.js` (writes `app/icon.png`, `app/largeIcon.png`, `logo-512.png`).
`tools/node/` is a local Node 22 (downloaded from nodejs.org, not installed system-wide) used for tests; it is not part of the app.

## Install on an LG TV (webOS)

Download `com.reeltv.app_1.0.0_all.ipk` from the **Releases** page. LG only lets you install your own apps when the TV is in **Developer Mode** (or rooted with the Homebrew Channel). Pick one way:

### A. Developer Mode (works on every LG webOS TV)

1. **LG developer account** (free): sign up at <https://webostv.developer.lge.com> → *Sign in* → *Create account*.
2. **On the TV**: open the **LG Content Store**, search **"Developer Mode"**, install it and open it.
3. Sign in with the developer account, switch **Dev Mode Status** to **On**. The TV restarts.
4. Open **Developer Mode** again and switch **Key Server** to **On**. Note the TV's **IP address** shown there.
5. **On a computer** on the same Wi-Fi, install **webOS Dev Manager** (<https://github.com/webosbrew/dev-manager-desktop/releases> — Windows, Mac, Linux).
6. In Dev Manager: **Add device** → enter the TV's IP address → it asks for the **passphrase** shown in the Developer Mode app on the TV → connect.
7. **Apps** tab → **Install** (or drag the `.ipk` in) → pick `com.reeltv.app_1.0.0_all.ipk`.
8. **Reel TV** is now on the TV's Home bar. Open it and scan the QR code with your phone to add your playlist.

Developer Mode runs for **50 hours** and then removes the app. Open the **Developer Mode** app and press **Extend** before it runs out (Dev Manager shows the time left and can extend it too).

Command-line alternative (LG's tools, `npm i -g @webos-tools/cli`):
```bash
ares-setup-device        # add the TV: IP, port 9922, user prisoner
ares-novacom --device tv --getkey   # enter the passphrase shown on the TV
ares-install --device tv com.reeltv.app_1.0.0_all.ipk
```

### B. Homebrew Channel (no 50-hour limit — only on some TVs)

If the TV's firmware can be rooted, the **Homebrew Channel** installs apps permanently with no Developer Mode timer:
1. Check whether your TV/firmware can be rooted at <https://www.webosbrew.org> (e.g. RootMyTV, or newer methods listed there). Newer firmware is often patched — don't update the TV if you want this.
2. Follow the instructions there to install the Homebrew Channel.
3. Copy the `.ipk` to a USB stick or a web link and install it from Homebrew Channel, or use webOS Dev Manager as above.

### Using it
- The TV and the phone must be on the **same Wi-Fi** for the QR / phone page.
- The TV needs **internet** to play IPTV streams.
- Remote: arrows/OK/Back, red = favorite, green = search, yellow = TV guide, blue = next playlist.

## Test on a Mac

Three servers are in `/Users/easter/Claude/.claude/launch.json`:
- `reel-helper` — `tools/node/bin/node service/server.js` (port 8686, the phone page and proxy)
- `mock-xtream` — `python3 tools/mock-xtream.py 8767` (fake provider: Xtream API with US/UK/IN/DE/Sports channels, XMLTV, short EPG, VOD/series info; username/password `demo`/`demo`, anything else → wrong login)
- `reel-app` — static server for `app/` on port 8790

Open `http://localhost:8790`. Arrow keys / Enter / Esc, letters r g y b = colour buttons. Plain M3U test: serve the mock's `get.php` output as a `.m3u` file (the mock's own get.php link is turned into Xtream).

## Status / tested

Tested on the Mac (2026-12-03) against the mock provider:
- Phone page → TV: scan link opened, Xtream login sent, TV added and loaded it by itself (16 live, 3 movies, 2 series, guide).
- Live TV regions, preview playing, side panel, full screen, Back to preview, short-EPG fallback, TV guide grid, favorites via red key, Continue watching / resume, movie details, series seasons/episodes, plain M3U with XMLTV, manual add on the TV, all four themes, encrypted storage survives reload, helper refuses LAN proxy use, validation messages.
- QR codes decode correctly (41–280 characters).

**Not tested yet**: on a real LG TV (webOS service start, Magic Remote, real IPTV streams), Stalker portals (no test portal), audio/subtitle track switching (not built: webOS `<video>` track APIs vary).

## Changes

### 2026-12-03 — 1.0.0
- Install guide for LG TVs (Developer Mode / Homebrew Channel) added; pushed to GitHub with the .ipk as a release.
- Interactive mockup (`mockup/index.html`) approved, then the app, helper service, phone page, QR encoder, packager and mock provider were built.
- Fixes found while testing: focus stuck on the side menu while a playlist loads; focus lost after a screen refresh; preview badge hidden under the video (separate overlay layer); HLS fires an `error` event without a real error (now ignored); preview kept playing over the TV guide; episode titles cleaned ("Show - S01E03 - Title" → "Title").
