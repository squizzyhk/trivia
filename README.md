# SquizQuiz

> **No Googling. Just knowing.**

SquizQuiz is a locally run Australian pub trivia prototype built around one idea: **phone-proof, knowledge-based trivia**. Every format rewards recall, deduction, and synthesis — never opinion, luck, or "what does the room think".

Phones are not banned; they are made useless for searching by design:
- **Short, server-enforced clocks** per stage (with a 500 ms network grace window).
- **Eyes-up prompts** (`showPromptOnPhones: false` by default): for Quick Squiz and Slow Reveal, questions appear on the pub TV and in the host's voice — never on phones, so there is nothing to copy-paste.
- **Nothing sent early & no client leaks:** question data is withheld until the clock starts, and before reveal the server strips answers, wall groups, chronology sort values, and map targets from display and phone payloads.
- **Pay-for-speed & one-shot mechanics:** Slow Reveal pays 5 / 3 / 2 / 1 across four clues with a single final lock-in and no right/wrong feedback until reveal.
- **Synthesis formats:** 16-tile connecting walls with red herrings and 4 lives, 5-item chronologies, unlabelled offline maps, and two-step questions.
- **Away signal:** team phones report when the browser tab is hidden during an open question (Page Visibility API). The host console displays `left the app ×N` as a banter prompt — never an automatic penalty.

---

## Surfaces

SquizQuiz runs from one laptop on the local network and serves three live surfaces plus a landing page and an offline format playground:

| Route | Surface | Intended device | Purpose |
|---|---|---|---|
| `/` | Landing page | Any | Links to Host, Display, Team, and `/dev` |
| `/host` | **Host Console** | Laptop / tablet (≥1024 px) | PIN-gated run sheet, one-button night progression (`Space` / `→`), clock controls, grouped marking review, team & score management |
| `/display` | **Venue Display** | 16:9 pub TV (read-only) | Full-screen lobby QR, live questions, countdown, lock-in strip, reveals, round leaderboards, and final podium |
| `/play` | **Team Controller** | Phone portrait (≥360 px) | One phone per table; QR join, auto-saving drafts, lock-in controls, automatic reconnect |
| `/dev` | **Format Playground** | Browser (no server needed) | All five formats with separate practice questions, never the live answer bank |

---

## Quick start (Development)

### Prerequisites
- **Node.js 24+** and **npm** (tested on Windows with Node 24 / npm 11).

### 1. Install and start

```powershell
npm install
npm run dev
```

`npm run dev` starts both processes together:
- **Client (Vite):** `http://localhost:5173` (listening on the LAN and proxying `/api` and `/socket.io` to the server)
- **Server (Express + Socket.IO):** `http://localhost:3001`

At boot, the server prints a banner with the room code, host PIN, and LAN join URL:

```text
Room:     SQUIZ
Host PIN: <printed locally>
Join URL: http://<your-laptop-LAN-IP>:5173/play?room=SQUIZ
```

### 2. Open the three surfaces

1. **Venue Display (TV / second monitor):** open `http://localhost:5173/display`, drag the window to the TV, and press `F11` for full-screen.
2. **Host Console (laptop):** open `http://localhost:5173/host` and unlock with Room Code **`SQUIZ`** and the PIN printed in the server terminal.
3. **Teams (phones on the same network):**
   - Scan the QR code shown on `/display`, **or**
   - Browse to `http://<your-laptop-LAN-IP>:5173/play`, enter room code **`SQUIZ`** and a unique team name (2–24 characters).
   - Refreshing or waking a phone automatically reconnects to the same team via `localStorage` with answers intact.
   - Questions stay on the TV. The phone is for locking answers. **Buzz** (off until a table turns it on) adds a short vibration on lock, on a scored reveal, and for a first-place finish.

### 3. Run a solo or fast demo

- **Simulated teams (optional):** open a second terminal and run:
  ```powershell
  npm run bots -- --teams 4
  ```
  This connects scripted demo teams so one person can showcase all three surfaces without extra phones.
- **Faster clocks:** set `SQUIZ_CLOCK_SCALE=0.5` in `.env` (or your shell) to halve the 11 minutes 25 seconds of question time. Allow extra time for introductions, marking, and reveals.
- **Step-by-step presenter guide:** follow [`docs/demo-script.md`](./docs/demo-script.md) for a ~10-minute host-led walkthrough.

---

## Demo / Production Mode (single port)

To serve the built client and Socket.IO from one Express server on port `3000`:

```powershell
npm run build
npm start
```

Everything is then served on `http://<your-laptop-LAN-IP>:3000` (`/`, `/host`, `/display`, `/play`, `/dev`).

---

## Built-in Demo Night

The prototype ships with **SquizQuiz Demo Night** (fictional venue: **The Squiz Arms**, 5 rounds, 11 questions, maximum score **47**):

| Round | Format | Questions | Default clock | Scoring |
|---|---|---|---|---|
| 1. **Quick Squiz** | Classic short answer (`classic`) | 3 | 30 s each | 2 pts each (fuzzy typo matching for 5+ chars; exact for numbers) |
| 2. **Slow Reveal** | Progressive clues (`clues`) | 2 | 20 s × 4 clues | 5 / 3 / 2 / 1 pts by clue locked; wrong is 0; one attempt |
| 3. **The Wall** | Connecting wall (`wall`) | 1 | 180 s | 16 tiles → 4 groups of 4; 4 lives; 1 pt/group + 2 clear bonus (max 6) |
| 4. **Timeline** | Chronology (`chrono`) | 2 | 60 s each | 5 items earliest → latest; all in order 5, 1 out 3, 2 out 1 (longest-run scoring) |
| 5. **Pin Drop** | Unlabelled SVG map (`map`) | 3 | 45 s each | Offline world/Australia outlines; distance-band scoring up to 5 pts |

All demo facts are double-sourced in [`docs/content-guide.md`](./docs/content-guide.md).

---

## Host Console Essentials

- **One primary button:** advances the night through every phase (`Start the night` → `First question` → `Start clock` → `Next clue` / `Lock answers` → `Reveal answer` → `Next question` / `Show scores` → `Next round` / `Finish night`).
- **Keyboard shortcuts:** `Space` or `→` (Right Arrow) triggers the primary button (ignored while typing in an input or when a confirmation modal is open). `?` opens the shortcut list. While a question clock is running, `P` pauses or resumes and `+` / `=` adds 10 seconds.
- **Next up:** a host-only line under the primary button previews the next round rule or question cue. It is not sent to the TV or team phones, and it does not include answers.
- **Cues:** the **Cues** button (off until you turn it on) plays a quiet tone on this laptop when answers lock, when the answer is revealed, and on the final podium. The TV stays silent.
- **Export results:** downloads a JSON scorecard (standings, adjustments, and per-question points). It is not the answer key.
- **Clock controls:** `Pause` / `Resume`, `+10s`, and `End stage now`.
- **Marking review (`question_locked`):** for typed answers, submissions are grouped by normalised text with team counts; one tap accepts or rejects an entire group before reveal.
- **Team & score controls:** live totals, `−1` / `+1` quick buttons, custom `Adjust` with optional note, inline `Rename`, `Remove` (with confirmation), and `Reset night` (optionally keeping joined teams in the lobby with scores reset to 0). On the final podium the reset dialog leaves **Keep joined teams** ticked, so a second sitting does not start with a rejoin. After a reveal, full-mark runs show as “N perfect in a row”, and a correct Slow Reveal lock on the first clue shows as a sharpest-lock callout (on the TV only once the answer is revealed).

---

## Configuration (`.env`)

All environment variables are optional. Copy `.env.example` to `.env` to override defaults (the server loads `.env` automatically on startup):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3001` in dev, `3000` with `npm start` (`--prod`) | Express / Socket.IO server port (note: Vite dev client always runs on `5173` and proxies to `PORT`) |
| `SQUIZ_ROOM_CODE` | `SQUIZ` | Room code shown on `/display` and entered by teams |
| `SQUIZ_HOST_PIN` | Generated locally | PIN required to unlock `/host`; the generated PIN is kept in `.data/host-pin` across restarts |
| `SQUIZ_CLOCK_SCALE` | `1` | Multiplier for all stage timers (e.g. `0.5` for a quick demo) |
| `SQUIZ_PUBLIC_URL` | Auto-detected LAN IP | Explicit base URL used in the lobby QR code and join link (useful for tunnels, custom hostnames, or picking a specific LAN IP) |

### Persistence & Clean Reset

The server writes debounced room snapshots to `.data/room-<CODE>.json` (git-ignored) and restores them automatically on restart if the night ID matches. To start completely fresh, either click **Reset night** in the Host Console or delete the `.data/` folder before starting the server.

---

## Useful Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run server (`:3001`, hot-reloading via `tsx watch`) and Vite client (`:5173`) |
| `npm run build` | Build production client bundle into `dist/client` |
| `npm start` | Start production server on `:3000` serving `dist/client` and Socket.IO |
| `npm run bots -- --teams 4` | Join 4 scripted bot teams for solo demos |
| `npm run typecheck` | Run TypeScript type checks (`tsc --noEmit`) |
| `npm test` | Run Vitest test suite (`src/**/*.test.{ts,tsx}`, `tests/**/*.test.ts`) |

---

## Windows & Venue Troubleshooting

### Windows Defender Firewall
On first launch of `npm run dev` or `npm start`, Windows Defender Firewall may prompt to allow **Node.js** network access.
- Tick **Private networks** and click **Allow access**.
- If you dismissed the prompt and phones time out trying to load the join URL, open **Windows Security → Firewall & network protection → Allow an app through firewall**, locate **Node.js JavaScript Runtime**, and allow it on **Private** networks (or add an inbound TCP rule for port `5173` in dev / `3000` in demo mode).
- Ensure your Windows Wi-Fi profile is set to **Private** (Settings → Network & internet → Wi-Fi → network properties) rather than **Public**, which blocks inbound LAN connections by default.

### Pub Wi-Fi Client Isolation & Hotspots
Many pub and hotel guest Wi-Fi networks enable **AP / client isolation**, which allows internet browsing while blocking phones from talking to your laptop.
- **Fastest fix (no internet required):** turn on a **phone hotspot** (or Windows **Mobile Hotspot**) and connect the host laptop and player phones to it. Restart the server so it detects the new hotspot LAN IP, and refresh `/display` for an updated QR code.
- **Tunnel fallback:** if everyone must stay on isolated Wi-Fi or mobile data, expose port `5173` (dev) or `3000` (`npm start`) through a tunnel (such as Cloudflare Tunnel or ngrok) and set `SQUIZ_PUBLIC_URL=https://<your-tunnel-host>` in `.env` before starting the server. The QR code on `/display` will point directly to the tunnel URL.

### Wrong IP Address in the QR Code (VPN / WSL / Docker)
SquizQuiz ranks physical Wi-Fi and Ethernet RFC1918 addresses ahead of virtual adapters (WSL, Hyper-V, Docker, VPNs), but if the displayed IP is not reachable from phones:
1. Run `ipconfig` in PowerShell and find the `IPv4 Address` under your active Wi-Fi or hotspot adapter.
2. Set `SQUIZ_PUBLIC_URL=http://<that-IP>:5173` (or `:3000` for `npm start`) in `.env` and restart the server.

### Phone Screen Sleep (Wake Lock on HTTP)
The team controller requests a browser Screen Wake Lock while seated, but modern mobile browsers only grant Wake Lock over **HTTPS** or `localhost`. On plain LAN `http://`, phones may still sleep after inactivity — waking or refreshing the page automatically reconnects the team to the live room without losing submitted or draft answers.

---

## Known Limitations (Prototype Scope)

- **Single room, in-memory state:** one room (`SQUIZ` by default) backed by a local `.data/` snapshot; no database, accounts, or multi-venue hosting.
- **Content is code:** nights are defined in TypeScript (`src/shared/content/demo-night.ts`); there is no question-authoring UI.
- **One controller per table:** designed for up to ~30 teams with one phone per table.
- **Pin Drop map:** offline unlabelled SVG coastlines (`world-atlas/countries-50m.json`) with per-question views (`australia`, `world`, or bounding box) — no pinch-zoom and no state borders.
- **Phone-proof means resistant, not immune:** short clocks, eyes-up screens, and synthesis formats make searching slow and unprofitable, and the away signal is informational for the host only (a second phone cannot be detected).
- **Working brand name:** all brand copy lives in `src/shared/brand.ts` so renaming is a single-file change.

---

## Further Reading

- [`docs/demo-script.md`](./docs/demo-script.md) — ~10-minute host-led live demo walkthrough.
- [`docs/qol-backlog.md`](./docs/qol-backlog.md) — live-night improvements shipped in the host, TV, and phone surfaces, and what was left for later.
- [`docs/content-guide.md`](./docs/content-guide.md) — writing rules, Wall uniqueness proof, and two-source fact-verification ledger.
- [`docs/prototype-plan.md`](./docs/prototype-plan.md) — full architecture, rules, and task breakdown.
