# SquizQuiz — Prototype Implementation Plan

Status: original prototype plan. The implemented demo uses a locally generated host PIN instead of the proposed shared default, and `/dev` uses separate practice questions. See `README.md` for current setup.
Working product name: **SquizQuiz** (use this everywhere: titles, UI labels, demo copy, room naming, docs).
Companion file: [`worker-tasks.md`](./worker-tasks.md) (task board and file ownership for parallel workers).

---

## 1. Product summary

SquizQuiz is an Australian pub trivia night built for people who actually know things. It competes with Quiz Meisters on a single promise: **phone-proof, knowledge-based trivia**. Every format rewards recall, reasoning and synthesis, never opinion, luck or "what does the room think". Phones are not banned; they are made useless by design: short server-enforced clocks, questions that live on the pub screen and in the host's voice (not on the phone), scoring that pays for answering early, and formats (connecting walls, orderings, unlabelled maps, multi-step questions) that a search engine or chatbot cannot solve inside the time allowed. The prototype is a locally run, single-room demo with three surfaces: a **host console** that runs the night, a **venue display** for the pub TV, and a **team controller** on each table's phone. It ships with a short demo night covering five formats: Quick Squiz (classic timed short answer), Slow Reveal (progressive clues, 5-3-2-1), The Wall (16 tiles into 4 groups), Timeline (chronology) and Pin Drop (map pinpoint).

Tagline for demo copy: **"No Googling. Just knowing."**

---

## 2. Tech stack and why

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript, one npm package | Game rules are shared between server and client, so one language and one `src/shared` folder remove a whole class of drift bugs. |
| Client | React 19 + Vite 8 (single-page app) | Fast dev loop, plain static build, no server rendering needed for a venue demo. |
| Styling | Tailwind CSS 4 via `@tailwindcss/vite` | Quick to build three very different layouts (TV, laptop, phone) from one set of brand tokens. |
| Server | Node 24 + Express 5 + Socket.IO 4 | One long-lived process holds the night in memory. Socket.IO gives rooms, acknowledgements and automatic reconnection, which matter on flaky pub Wi-Fi. |
| Run/dev | `tsx` (runs the TypeScript server directly), `concurrently` | No separate server build step. |
| Validation | Zod 4 | Every socket payload from a phone is validated on the server. |
| Tests | Vitest 5 | Game engine and format rules are pure functions, so they are cheap to test thoroughly. |
| Map | `d3-geo` + `topojson-client` + `world-atlas` (bundled data, drawn as SVG) | Works with no internet, needs no API key, and the map has **no place labels**, which a tile map (Leaflet/Google) would leak. |
| Ordering | `@dnd-kit/core` + `@dnd-kit/sortable` | Reliable touch drag on phones; up/down buttons are the fallback. |
| Join code | `qrcode.react` | Teams scan the TV to join. |
| Fonts | `@fontsource/archivo-black` (headings), `@fontsource-variable/inter` (body) | Self-hosted, so the venue needs no internet. |

Versions checked on npm on 9 Dec 2026 (all exist; Node 24.18 and npm 11.16 are installed on this machine, `pnpm` is not): vite 8.4, react 19.3, typescript 7.0, tailwindcss 4.3, socket.io 4.8, express 5.3, tsx 4.23, vitest 5.1, zod 4.6, d3-geo 3.1, topojson-client 3.1, world-atlas 2.0, @dnd-kit/core 6.3, @dnd-kit/sortable 10.0, qrcode.react 4.2, concurrently 10.1. T00 installs the current versions and the lockfile pins them.

**Why not Next.js** (the suggested default): the hard part of this product is one authoritative, long-lived realtime room. Next.js route handlers do not hold WebSocket connections, so it would need a custom server anyway, which gives up most of what Next.js offers, and nothing here needs server rendering or SEO. Vite + a small Node server is the same React code with fewer moving parts. The React components would move to Next.js later with little change if a marketing site or hosted version is wanted.

**Deliberately not used:** a router library (four routes; a 15-line pathname switch in `App.tsx` is enough), a state library (the server sends full snapshots; React state holds the latest one), a database, an ORM, auth libraries, map tile services, Playwright.

---

## 3. Architecture

### 3.1 Topology

```
                 one Node process (laptop at the venue)
        ┌────────────────────────────────────────────────┐
        │  Express: /api/info, /api/health, static files │
        │  Socket.IO: one room, code "SQUIZ"             │
        │  Engine (pure reducer) + per-room clock timer  │
        │  Snapshot file: .data/room-SQUIZ.json          │
        └───────────────┬────────────────────────────────┘
                        │ WebSocket, pub Wi-Fi / hotspot
      ┌─────────────────┼──────────────────────┐
      ▼                 ▼                      ▼
  /host            /display               /play
  Host console     Venue display          Team controller
  (laptop/tablet)  (TV, read-only)        (one phone per table)
```

- Dev: Vite on port 5173 (listening on the LAN) proxies `/api` and `/socket.io` to the server on 3001. Phones open `http://<laptop-LAN-IP>:5173/play`.
- Demo/production mode: `npm run build` then `npm start`; Express serves the built client and Socket.IO on one port (3000).
- `/` is a landing page with the SquizQuiz logo and three buttons: Host, Display, Join.
- `/dev` is a format playground (no server needed) used by format workers; see 3.7.

### 3.2 State and sync

- **The server is the only source of truth.** One `RoomState` per room, kept in memory. The prototype runs exactly one room, code `SQUIZ` (override with `SQUIZ_ROOM_CODE`), created at boot with the demo night loaded.
- **The engine is a pure reducer** in `src/shared/engine`: `reduce(state, action, { now, night }) → { state, error? }`. No timers, no I/O, no randomness inside it (shuffles are seeded by question id). This is what makes it testable and lets the `/dev` playground reuse the same rules.
- **Sync is by full snapshot.** After every accepted action the server sends each connected socket a `view` built for its audience (`viewFor(state, night, audience, now)`). No diffs or patches: with up to ~30 teams the payload is a few kilobytes, and full snapshots make reconnection trivial.
- **Scores are derived, never stored.** A team's total is the sum of its markings on revealed questions plus manual adjustments, recomputed each time.

Socket events (final shapes live in `src/shared/protocol.ts`, with Zod schemas):

| Direction | Event | Payload | Ack |
|---|---|---|---|
| client → server | `hello` | `{ code, role: 'host', pin }` or `{ code, role: 'display' }` or `{ code, role: 'team', name?, teamId?, secret? }` | `{ ok, teamId?, secret?, error? }` |
| client → server | `host:action` | `HostAction` (see 3.3) | `{ ok, error? }` |
| client → server | `team:answer` | `{ questionId, payload, final }` | `{ ok, error?, feedback? }` |
| client → server | `team:focus` | `{ questionId, visible }` | none |
| client → server | `time:sync` | `{ t0 }` | `{ t0, serverNow }` |
| server → client | `view` | `HostView`, `DisplayView` or `TeamView` | none |

### 3.3 Night phase machine

```
lobby → round_intro → question_ready → question_open → question_locked
      → question_revealed → (next question_ready | round_scores)
round_scores → (next round_intro | final)
```

| Phase | Venue display shows | Teams can | Host's main button |
|---|---|---|---|
| `lobby` | SquizQuiz logo, QR, room code, teams as they join | join, rename | Start the night |
| `round_intro` | Round name and a one-line rule | wait | First question |
| `question_ready` | Title card only ("Question 2 of 3"), **no question text** | wait | Start clock |
| `question_open` | The question (or current clue / wall / list / map), countdown, who has locked in | draft and lock answers | End stage now (next clue or lock) |
| `question_locked` | "Locked. Answers are in." | nothing | Reveal answer (after optional marking review) |
| `question_revealed` | Answer, each team's result | see own result | Next question / Show scores |
| `round_scores` | Leaderboard | see own rank | Next round / Finish |
| `final` | Podium and full table, "Thanks for playing SquizQuiz" | see final rank | Reset night |

Host actions: `ADVANCE` (the one big button; meaning depends on phase as above), `PAUSE_CLOCK`, `RESUME_CLOCK`, `ADD_TIME { seconds }`, `OVERRIDE_MARKING { questionId, teamId, points }`, `ADJUST_SCORE { teamId, delta, note? }`, `RENAME_TEAM`, `REMOVE_TEAM`, `RESET_NIGHT { keepTeams }`.
System actions (raised by the server, not by clients): `TEAM_JOIN`, `TEAM_CONNECTION`, `TEAM_ANSWER`, `TEAM_FOCUS`, `STAGE_EXPIRED { questionId, stageIndex }`.

Points are awarded at `question_revealed`. The venue display shows the leaderboard only at `round_scores` and `final` (suspense); the host always sees live totals.

### 3.4 Clocks

- A question has one or more **stages**, each with its own length. Progressive clues have four stages (one per clue); every other format has one.
- State holds `clock: { stageIndex, endsAt, pausedRemainingMs? }`. The server keeps one `setTimeout` per room, re-armed after every state change, which raises `STAGE_EXPIRED`. Stale expiries (wrong question or stage) are ignored, so the action is safe to raise twice.
- Clients show the countdown from `endsAt` using a clock offset measured with `time:sync` on connect (median of 5 round trips). The client clock is cosmetic; **the server decides lateness**, with a 500 ms grace for network delay.
- "Whatever is on your screen when the clock dies is your answer": phones send drafts as the team edits (debounced), and at expiry the latest draft is treated as locked.
- `SQUIZ_CLOCK_SCALE` (default `1`) multiplies every stage length, for fast run-throughs and tests.

### 3.5 Views and the no-leak rule

`viewFor` builds a different snapshot per audience:

- `HostView`: everything, including answers, every team's submission, markings and live totals.
- `DisplayView` and `TeamView`: the **public** form of the current question only once the phase is `question_open` or later; reveal data only at `question_revealed` or later; leaderboard only at `round_scores` / `final`. `TeamView` adds that team's own answer state, own score and (after reveal) own marking.

Hard rule, enforced by a test: before reveal, the serialised `DisplayView` and `TeamView` contain no answer text, no wall group membership, no chronology sort values and no map target. Opening browser dev tools on a phone must not help.

### 3.6 Identity and reconnection (deliberately minimal)

- **Host:** a PIN (`SQUIZ_HOST_PIN`, default `2468`, printed in the server console at boot), entered once and kept in `localStorage`.
- **Display:** no credentials, read-only.
- **Team:** joins with room code and team name; the server returns `teamId` and a random `secret`, kept in `localStorage`. On reconnect the phone sends both and resumes the same team with its answers intact. Team names are unique per room (case-insensitive), 2 to 24 characters.

### 3.7 Format plug-in contract

Each format is a vertical slice owned by one worker: a rules module in `src/shared/formats/<kind>/` and three React components in `src/client/formats/<kind>/`. T01 writes the final interface; this is the intended shape.

```ts
// src/shared/formats/contract.ts
export interface FormatModule<Q, A, Pub, Rev> {
  kind: Q['kind'];
  /** Stage lengths in seconds; one entry per stage. */
  stages(q: Q): number[];
  /** What display and teams may see during the given stage. Must not contain answers. */
  toPublic(q: Q, stageIndex: number): Pub;
  /** Apply a draft or final submission. Called many times for The Wall (one call per guess). */
  submit(q: Q, prev: A | undefined, payload: unknown,
         ctx: { stageIndex: number; final: boolean }): { answer: A; feedback?: unknown } | { error: string };
  /** Treat the current draft as final when the clock expires. */
  finalise(q: Q, prev: A | undefined, ctx: { stageIndex: number }): A | undefined;
  /** Automatic marking, run when the question locks. */
  mark(q: Q, answer: A | undefined): Marking; // { points, max, verdict: 'correct'|'partial'|'wrong'|'none', detail? }
  /** Whether this team is finished (drives the "locked in" strip). */
  isLocked(answer: A | undefined): boolean;
  /** Everything shown at reveal. */
  toReveal(q: Q): Rev;
}

// src/client/formats/contract.ts
export interface FormatUI {
  Team:    React.FC<TeamFormatProps>;    // question (public), my answer, clock, phase, reveal?, onDraft, onLock
  Display: React.FC<DisplayFormatProps>; // question (public), clock, phase, reveal?, team statuses, team results
  Host:    React.FC<HostFormatProps>;    // full question, all answers, markings, phase, onOverride
}
```

Two registries map `kind` to module and UI: `src/shared/formats/index.ts` and `src/client/formats/registry.tsx`. T01 creates both already wired to all five kinds (as stubs), so format workers never edit a registry.

**`/dev` playground** (built in T01): renders any format's `Team`, `Display` and `Host` components side by side against a sample question, driving them with the real rules module in local memory, with buttons to step stage and phase. Format workers verify their slice here without waiting for the server or the surfaces.

### 3.8 Phone-proofing mechanics (cross-cutting)

1. **Short, server-enforced clocks** per stage (20 to 45 seconds for single answers).
2. **Eyes up:** for Quick Squiz and Slow Reveal the question text appears only on the venue display and in the host's voice. The phone shows an answer box, not the question, so there is nothing to copy into a search box. (Night-level setting `showPromptOnPhones`, default `false`.)
3. **Nothing early:** the question is not sent to displays or phones until the clock starts.
4. **Pay for speed:** Slow Reveal gives 5-3-2-1; looking it up costs points even when it works.
5. **One shot:** a Slow Reveal lock-in is final, and teams are not told whether they were right until the reveal.
6. **Synthesis formats:** walls with red herrings, orderings, unlabelled maps and two-step questions have no single searchable string.
7. **Limited guesses** on The Wall (4 lives), so trial and error is not a strategy.
8. **Away signal:** the team controller reports when it loses focus during an open question (Page Visibility API). The host console shows "left the app ×2" beside that team. It is a prompt for banter, never an automatic penalty, and a second phone defeats it.

### 3.9 Persistence

The server writes the room state to `.data/room-<CODE>.json` (debounced 250 ms) and reloads it at boot if the night id matches. This survives server restarts during development (`tsx watch`) and a crash mid-demo. `RESET_NIGHT` or deleting `.data/` starts clean. No database.

---

## 4. MVP feature list (a demoable night)

### 4.1 Host console (`/host`, laptop or tablet, 1024 px and wider)

- PIN gate, then the console.
- Run sheet: rounds and questions with status (done / current / upcoming).
- Current question panel: full question, answer, host note, format-specific host view.
- One large primary button whose label is the next step ("Start clock", "Next clue", "Reveal answer", ...). Space or right arrow triggers it.
- Clock controls: pause/resume, +10 seconds, end stage now.
- Team list: connected indicator, locked-in indicator, away count, live total, +/- score adjust, rename, remove.
- Marking review at `question_locked` for typed answers: submissions grouped by normalised text with team counts; one tap accepts or rejects a whole group.
- Join info (URL, room code `SQUIZ`) and "Reset night".

### 4.2 Venue display (`/display`, 16:9 TV, readable from 8 metres)

- A layout for every phase in 3.3; no controls; no scrolling.
- Lobby: logo, tagline, QR code and plain URL, room code, team names appearing as they join.
- Open question: format display component, large countdown, strip of team names that tick when locked in.
- Reveal: format reveal view (answer plus each team's result).
- Leaderboard with shared ranks for ties; podium on `final`.
- Clear "reconnecting" state if the socket drops.

### 4.3 Team controller (`/play`, phone portrait, 360 px and wider)

- Join: room code (pre-filled from the QR link), team name.
- Header: team name, own score, connection dot.
- Waiting states for every non-question phase ("Eyes on the big screen").
- Format team component with a large "Lock in" button; clear locked state.
- After reveal: own result and points.
- Reconnects to the same team after refresh, sleep or Wi-Fi drop.
- Away signal (3.8, item 8). Screen wake lock where the browser allows it.

### 4.4 Formats

Points and times are per-question content fields; the values below are the demo defaults.

| Format (demo round name) | Team interaction | Clock | Scoring |
|---|---|---|---|
| **Classic** ("Quick Squiz") | Type a short answer, lock in. | 30 s | 2 points if correct. |
| **Progressive clues** ("Slow Reveal") | Four clues appear one at a time, hardest first. Lock in one answer at any clue. | 20 s per clue | 5, 3, 2 or 1 by the clue showing when locked. Wrong is 0. One attempt. |
| **Connecting wall** ("The Wall") | 16 tiles. Select 4, submit as a group. Found groups lock and colour. Finding three completes the fourth. | 180 s | 1 per group found, +2 for clearing the wall (max 6). 4 lives; a wrong group costs one; at 0 the wall freezes. |
| **Chronology** ("Timeline") | Put 5 items in order, earliest first, by drag or up/down buttons. | 60 s | All in order 5; one item out of place 3; two out 1; otherwise 0. |
| **Map pinpoint** ("Pin Drop") | Tap an unlabelled map to drop a pin, drag to adjust, lock in. | 45 s | By distance band, e.g. Australia view: within 150 km 5, 400 km 3, 800 km 2, 1,500 km 1. |

Format rules in detail:

- **Answer matching (Classic and Slow Reveal).** Normalise both sides: lower-case, strip accents and punctuation, drop a leading "the/a/an", collapse spaces. Correct if it equals any accepted answer, or is within edit distance 1 (accepted answer of 5 to 9 characters) or 2 (10 or more). Numeric answers must match exactly. The host can overrule any marking.
- **Slow Reveal.** A draft still on screen when the last clue expires counts as locked at 1 point. The display shows who has locked, not whether they are right.
- **The Wall.** Tile order is a shuffle seeded by question id, the same for every team and the display. Tile ids are assigned after the shuffle (`t0` to `t15`) so ids reveal nothing. The server checks each guess and returns "group found" or "no", with remaining lives. Content must have exactly one valid solution (the content validator cannot prove this; the author must, see 5.3).
- **Timeline.** "Items out of place" is the item count minus the longest run of items already in correct relative order (longest increasing subsequence). This rewards knowing the order even when one early slip shifts everything, which fixed-position scoring punishes. The starting order is a seeded shuffle that is never the correct order. No two items may share a sort value.
- **Pin Drop.** The map is an SVG drawn from bundled country outlines (`world-atlas/countries-50m.json`), with no labels and no state borders. Each question sets a view (`australia`, `world`, or a bounding box). A tap is converted to latitude/longitude by inverting the projection; distance is great-circle. While dragging, the pin is drawn above the finger so it is not hidden. At reveal the display shows the true location and every team's pin with its distance. This is a real implementation, not a stub; pinch-zoom is left out.

### 4.5 Demo support

- `npm run bots -- --teams 4`: scripted fake teams (Quizzy Rascals, Les Quizerables, Agatha Quiztie, The Squizzards) that join and answer with a mix of right and wrong, so one person can demo all three surfaces.
- `SQUIZ_CLOCK_SCALE` for a fast run-through.

---

## 5. Sample round structure

### 5.1 A full two-hour SquizQuiz night (the product shape)

| Time | Segment | Content |
|---|---|---|
| 6:45 | Lobby | Teams scan the TV and join. |
| 7:00 | Round 1: Quick Squiz | 8 classic questions |
| 7:15 | Round 2: Slow Reveal | 5 progressive-clue questions |
| 7:30 | Round 3: The Wall | 2 walls |
| 7:40 | Scores and bar break | Leaderboard |
| 7:55 | Round 4: Timeline | 4 orderings |
| 8:05 | Round 5: Pin Drop | 5 pins |
| 8:15 | Round 6: Quick Squiz II | 8 classic questions, themed |
| 8:30 | Scores and bar break | Leaderboard |
| 8:40 | Round 7: Final Slow Reveal | 4 questions, double points |
| 8:50 | Podium | Winners, thanks, next week |

### 5.2 The demo night (same shape, about 18 minutes; about 9 with clock scale 0.5)

Night title: **SquizQuiz Demo Night**. Fictional venue: **The Squiz Arms**. Room code: **SQUIZ**.

| Step | Round | Questions | Clock time |
|---|---|---|---|
| 0 | Lobby | Teams join by QR | - |
| 1 | Quick Squiz | 3 classic | 3 × 30 s |
| 2 | Slow Reveal | 2 progressive clues | 2 × 80 s |
| 3 | The Wall | 1 wall | 180 s |
| - | Scores | Leaderboard | - |
| 4 | Timeline | 2 orderings | 2 × 60 s |
| 5 | Pin Drop | 3 pins | 3 × 45 s |
| - | Podium | Final table | - |

Maximum score: 6 + 10 + 6 + 10 + 15 = 47.

### 5.3 Sample content (drafted from memory; T06 must verify every fact against two reliable sources before it ships)

**Round 1, Quick Squiz** (2 points each, 30 s)

1. Add the number of players one AFL team has on the field to the number one netball team has on court. What is the total? **25** (18 + 7). Accept: `25`, `twenty five`, `twenty-five`.
2. The "black box" flight recorder was invented by Australian scientist David Warren. What colour are black boxes actually painted? **Orange.**
3. Which Australian state capital is named after the British Prime Minister who was in office when Queen Victoria came to the throne? **Melbourne** (Lord Melbourne, 1837).

**Round 2, Slow Reveal** (5-3-2-1, 20 s per clue)

1. Category: Who am I? Answer: **Phar Lap.**
   - 5: My name comes from a word for "lightning" in the Zhuang and Thai languages.
   - 3: I was born near Timaru, New Zealand, in 1926 and sold for just 160 guineas.
   - 2: My heart is in Canberra, my hide is in Melbourne and my skeleton is in Wellington.
   - 1: I am the chestnut racehorse who won the 1930 Melbourne Cup and died in California in 1932.
2. Category: What am I? Answer: **Platypus.** Accept: `platypus`, `duck-billed platypus`.
   - 5: When a specimen of me first reached Britain in 1799, naturalist George Shaw suspected a hoax and checked it for stitches.
   - 3: I hunt with my eyes, ears and nostrils shut, finding prey by sensing electric fields.
   - 2: Males of my kind carry a venomous spur on each hind leg.
   - 1: I am the egg-laying, duck-billed mammal on Australia's 20-cent coin.

**Round 3, The Wall** (180 s, 4 lives, max 6)

| Connection | Tiles |
|---|---|
| Australian Prime Ministers | HOLT, FISHER, HUGHES, BARTON |
| Australian universities | DEAKIN, CURTIN, MONASH, BOND |
| Explorers who charted Australia | COOK, FLINDERS, STURT, BASS |
| Parts of a book | PAGE, SPINE, JACKET, INDEX |

Red herrings: Deakin, Curtin, Cook and Page were also Prime Ministers; Flinders, Sturt and Cook also name universities; Bass and Fisher suggest fishing. Uniqueness argument: only four tiles can be book parts, so PAGE is fixed; only four can be explorers, so COOK, FLINDERS and STURT are fixed; that leaves exactly four possible universities, which fixes DEAKIN and CURTIN; the rest are Prime Ministers.

**Round 4, Timeline** (60 s each, max 5)

1. Order these Australian moments, earliest first: Federation (1901); Sydney Harbour Bridge opens (1932); Melbourne hosts the Olympics (1956); decimal currency arrives (1966); Sydney Opera House opens (1973).
2. Order these by the year they first appeared: Vegemite (1923); the Hills Hoist (1945); the Tim Tam (1964); the first multi-channel cochlear implant (1978); Google Maps (2005).

**Round 5, Pin Drop** (45 s each, max 5)

1. Drop your pin on Uluru. Target -25.3444, 131.0369. View: Australia. Bands: 150 km 5, 400 km 3, 800 km 2, 1,500 km 1.
2. Drop your pin on the home port of the AFL's Dockers. Target Fremantle, -32.0569, 115.7439. View: Australia. Same bands.
3. Drop your pin on the city that hosted the Summer Olympics immediately before Sydney. Target Atlanta, 33.7490, -84.3880. View: world. Bands: 750 km 5, 1,500 km 3, 3,000 km 2, 5,000 km 1.

Content rules for writers (T06 expands these into `docs/content-guide.md`): every question has one defensible answer; prefer two-step questions over single searchable facts; nothing asks for an opinion or a guess at what others think; Australian flavour without requiring it; clue 1 of a Slow Reveal must be gettable by an expert and not a giveaway string.

---

## 6. File and folder structure

```
trivia/
├─ README.md                       T16
├─ package.json  package-lock.json T00 (frozen afterwards)
├─ tsconfig.json  vite.config.ts   T00 (frozen)
├─ index.html  .gitignore  .env.example   T00
├─ public/
│  └─ favicon.svg                  T00
├─ docs/
│  ├─ prototype-plan.md            this file
│  ├─ worker-tasks.md              task board
│  ├─ content-guide.md             T06
│  └─ demo-script.md               T16
├─ scripts/
│  └─ bots.ts                      T15
├─ tests/
│  └─ e2e.test.ts                  T15 (whole demo night over real sockets)
├─ .data/                          runtime snapshots, git-ignored
└─ src/
   ├─ shared/                      imported by server and client; no DOM, no Node APIs
   │  ├─ brand.ts                  T01 (frozen): name, tagline, colours, default room code
   │  ├─ types.ts                  T01 (frozen): Night, Round, RoomState, Phase, Team, Marking, views
   │  ├─ protocol.ts               T01 (frozen): event names, payload types, Zod schemas
   │  ├─ util/                     T02
   │  │  ├─ answer-match.ts (+ .test.ts)
   │  │  ├─ geo.ts (+ .test.ts)            great-circle distance
   │  │  ├─ sequence.ts (+ .test.ts)       seeded shuffle, longest increasing subsequence
   │  │  └─ clock.ts (+ .test.ts)          remaining time, offset maths
   │  ├─ formats/
   │  │  ├─ contract.ts            T01 (frozen)
   │  │  ├─ index.ts               T01 (frozen): registry of the five modules
   │  │  ├─ classic/  types.ts, logic.ts, logic.test.ts     T07
   │  │  ├─ clues/    types.ts, logic.ts, logic.test.ts     T08
   │  │  ├─ wall/     types.ts, logic.ts, logic.test.ts     T09
   │  │  ├─ chrono/   types.ts, logic.ts, logic.test.ts     T10
   │  │  └─ map/      types.ts, logic.ts, logic.test.ts     T11
   │  ├─ engine/                   T03 (T01 creates stubs with final signatures)
   │  │  ├─ index.ts               createRoom, reduce, viewFor, scoresOf
   │  │  ├─ reducer.ts  phases.ts  views.ts  scores.ts
   │  │  └─ *.test.ts
   │  └─ content/                  T06 (T01 creates a one-question-per-format placeholder)
   │     ├─ demo-night.ts
   │     ├─ validate.ts
   │     └─ content.test.ts
   ├─ server/                      T04 (T00 creates a minimal index.ts)
   │  ├─ index.ts                  Express, Socket.IO, static serving, --prod flag
   │  ├─ room-host.ts              socket handlers, audience rooms, clock timer
   │  ├─ persistence.ts            .data snapshots
   │  ├─ lan.ts                    LAN address discovery for the join URL
   │  └─ *.test.ts
   └─ client/
      ├─ main.tsx                  T00
      ├─ styles.css                T00 creates (Tailwind + brand tokens); T05 owns afterwards
      ├─ App.tsx                   T01 (frozen): pathname switch → surfaces
      ├─ lib/                      T05 (T01 creates stubs with final signatures)
      │  ├─ socket.ts  useRoom.ts  useCountdown.ts  storage.ts
      ├─ components/               T05 (T01 creates basic working versions; props frozen)
      │  ├─ Button.tsx  Panel.tsx  Countdown.tsx  Logo.tsx
      │  ├─ Leaderboard.tsx  JoinQR.tsx  ConnectionBadge.tsx
      ├─ formats/
      │  ├─ contract.ts            T01 (frozen)
      │  ├─ registry.tsx           T01 (frozen)
      │  ├─ classic/  Team.tsx, Display.tsx, Host.tsx       T07
      │  ├─ clues/    Team.tsx, Display.tsx, Host.tsx       T08
      │  ├─ wall/     Team.tsx, Display.tsx, Host.tsx, ...  T09
      │  ├─ chrono/   Team.tsx, Display.tsx, Host.tsx, ...  T10
      │  └─ map/      Team.tsx, Display.tsx, Host.tsx, MapCanvas.tsx   T11
      └─ surfaces/
         ├─ home/     HomePage.tsx                          T05
         ├─ dev/      DevPlayground.tsx                     T01
         ├─ host/     HostPage.tsx, ...                     T12
         ├─ display/  DisplayPage.tsx, ...                  T13
         └─ team/     TeamPage.tsx, JoinForm.tsx, ...       T14
```

Conventions: relative imports only (no path aliases, so Vite, `tsx` and Vitest all resolve the same way). `src/shared` must not import from `src/server` or `src/client`. Tests sit beside the code as `*.test.ts`. Brand strings come from `src/shared/brand.ts`, never hard-coded, so a rename is a one-file change.

---

## 7. Ordered implementation tasks

Waves run in order; tasks inside a wave run in parallel. Sizes: S about an hour, M a few hours, L most of a day for one worker. "Global checks" means `npm run typecheck` and `npm test` both pass. Workers do not commit; the orchestrator handles git.

### Wave A (one worker)

**T00 Scaffold and tooling** (S). Depends on: nothing.
Create the npm package (`"name": "squizquiz"`), install every dependency in section 2, configure TypeScript, Vite (React and Tailwind plugins, `server.host: true`, proxy of `/api` and `/socket.io` with WebSocket support to port 3001, build output `dist/client`, Vitest block that picks up `src/**/*.test.ts` and `tests/**/*.test.ts`), `.gitignore` (`node_modules`, `dist`, `.data`, `.env`), `.env.example`, npm scripts (`dev`, `build`, `start`, `test`, `typecheck`, `bots`), a minimal server (`/api/health`, Socket.IO attached, `--prod` serves `dist/client`), a minimal client page, Tailwind theme tokens for the brand palette.
Acceptance:
- `npm install` finishes with no errors on Node 24 / Windows.
- `npm run dev` starts server and client; `http://localhost:5173` shows a page titled "SquizQuiz"; `http://localhost:5173/api/health` returns `{ "ok": true }` through the proxy.
- `npm run build` then `npm start` serves the same page on port 3000.
- Global checks pass (one trivial test exists).
- No later task needs to edit `package.json`.

### Wave B (two workers in parallel)

**T01 Contracts, stubs and dev playground** (L, critical path; give it to the strongest worker). Depends on: T00.
Write `brand.ts`, `types.ts`, `protocol.ts`, both format contracts and registries, each format's `types.ts` following section 4.4 and 5.3, stub `logic.ts` and stub `Team/Display/Host` components for all five formats, engine stubs with final signatures, `lib/` stubs with final signatures, basic working `components/`, `App.tsx` routing (`/`, `/host`, `/display`, `/play`, `/dev`) to stub pages, a placeholder demo night with one question per format, and the `/dev` playground (3.7).
Acceptance:
- Global checks pass; `npm run dev` shows a stub page with the SquizQuiz logo at each of the five routes.
- `/dev` lists the five formats and renders the three stub components for each, with working stage and phase steppers.
- Every exported type and function that later tasks rely on exists with its final signature and a doc comment; `types.ts` and `protocol.ts` cover everything in sections 3.2 to 3.7.
- Zod schemas exist for every client-to-server payload.
- The string "SquizQuiz" appears in source only in `brand.ts` and `index.html`.

**T02 Shared utilities** (S). Depends on: T00.
Implement and test `answer-match.ts` (rules in 4.4), `geo.ts` (great-circle km), `sequence.ts` (seeded shuffle; longest increasing subsequence), `clock.ts` (remaining ms, offset from sync samples).
Acceptance:
- Matching tests cover: case, accents, punctuation, leading articles, edit-distance thresholds at lengths 4/5/9/10, numeric exactness (`25` does not match `26`), multiple accepted answers.
- Sydney to Melbourne distance is 713 km ± 5.
- Seeded shuffle returns the same order for the same seed and a permutation of the input.
- Global checks pass.

### Wave C (up to nine workers in parallel)

**T03 Engine core** (L). Depends on: T01, T02.
Implement `createRoom`, `reduce`, `viewFor`, `scoresOf`: the phase machine (3.3), stages and clock state (3.4), team join/rename/remove/reconnect, answer intake through the format registry, marking at lock, overrides, adjustments, derived scores with shared ranks, reset, away counts.
Acceptance:
- A test drives a whole night (using the placeholder night and fake format modules where needed) from `lobby` to `final` using only `reduce`, asserting phase order and final totals.
- Late answers (after `endsAt` + 500 ms), answers for the wrong question, and answers from unknown teams are rejected with an error and no state change.
- `STAGE_EXPIRED` for a stale stage is a no-op; pausing and resuming preserves remaining time; `ADD_TIME` extends `endsAt`.
- No-leak test (3.5): before reveal, serialised `DisplayView` and `TeamView` contain none of the answer strings, group memberships, sort values or coordinates of the current question.
- `reduce` never mutates its input (test with a frozen state).
- Global checks pass.

**T04 Server** (M). Depends on: T01.
Implement `hello` handling for the three roles (PIN check, team create/resume), Socket.IO audience rooms, `host:action` and `team:*` handlers with Zod validation, the per-room clock timer, broadcast of per-audience views, `time:sync`, `/api/info` (`{ roomCode, joinUrls, brandName }` using LAN addresses or `SQUIZ_PUBLIC_URL`), snapshots (3.9), `SQUIZ_CLOCK_SCALE`, console banner at boot showing SquizQuiz, the join URL and the host PIN.
Acceptance:
- An in-process test starts the server on a random port, connects a host, a display and two teams with `socket.io-client`, and each receives a `view` of the right kind after `hello`.
- A wrong PIN is refused; a team socket sending `host:action` is refused; malformed payloads are refused without crashing.
- A team that disconnects and reconnects with its `teamId` and `secret` resumes the same team.
- Killing and restarting the server restores the room from `.data/`.
- Global checks pass.

**T05 Client shell, brand and shared components** (M). Depends on: T01.
Implement `lib/` (socket connection with reconnect, `useRoom(role)` returning the latest view plus `send` helpers, `useCountdown` using the server offset, `localStorage` helpers), finish `components/` (keeping T01's props), the brand styling in `styles.css` (dark pub-screen theme, fonts), and `HomePage`.
Acceptance:
- `useRoom` exposes connection status (`connecting`, `live`, `reconnecting`) and recovers automatically when the server restarts.
- `Countdown` shows whole seconds, turns to a warning colour in the last 5 seconds, and never shows a negative number.
- `JoinQR` renders a scannable code for a URL from `/api/info`.
- `/` shows the SquizQuiz logo, tagline and three large links; usable at 360 px wide and at 1920 × 1080.
- Global checks pass.

**T06 Demo content and content validator** (M). Depends on: T01.
Replace the placeholder with the demo night in 5.2 and 5.3; write `validate.ts` (structural checks) and `docs/content-guide.md`.
Acceptance:
- Every fact in the demo night is confirmed against two reliable sources; corrections are applied and listed in the content guide.
- Validator test passes for the demo night and fails for: a wall without exactly 4 groups of 4 unique tiles, duplicate tile text, a chronology with tied sort values or fewer than 4 items, a clue question whose clue count differs from its value count, a map target outside valid coordinates or with bands not ascending in distance and descending in points, any question without an id or with a duplicate id.
- The wall's uniqueness argument is written in the content guide.
- Nothing in the demo night is an opinion or survey question.
- Global checks pass.

**T07 Format: Classic / Quick Squiz** (M). Depends on: T01, T02.
Acceptance:
- Logic tests: correct, fuzzy-correct, wrong, empty, draft-then-expiry, lock-then-edit refused.
- `/dev`: Team shows an answer box and Lock in button (no question text unless `showPromptOnPhones`); input font is at least 16 px (no iOS zoom); Display shows the question large, then the answer and each team's result at reveal; Host shows submissions grouped by normalised text with accept/reject per group.
- Global checks pass.

**T08 Format: Progressive clues / Slow Reveal** (M). Depends on: T01, T02.
Acceptance:
- Logic tests: lock at each stage gives 5/3/2/1 when correct and 0 when wrong; second lock refused; draft at final expiry scores as stage 4; `toPublic(q, n)` contains clues 1..n only.
- `/dev`: Display shows clues stacking with the current value prominent ("Worth 3"); Team shows the current value on the Lock in button and a clear locked state without right/wrong; Host shows all four clues, the answer and when each team locked.
- Global checks pass.

**T09 Format: Connecting wall / The Wall** (L). Depends on: T01, T02.
Acceptance:
- Logic tests: correct group found; wrong group costs a life; repeated identical wrong guess still costs a life; third group auto-completes the fourth; at 0 lives further guesses are refused; a guess that is not 4 distinct unfound tiles is refused; score is groups + 2 bonus; `toPublic` has 16 shuffled tiles with opaque ids and no group data.
- `/dev`: Team shows a 4 × 4 grid usable at 360 px, tap to select up to 4, submit, found groups coloured and moved to the top, lives shown, brief "not a group" feedback; Display shows the wall and each team's groups-found count (not which groups); reveal shows the four groups with their connections; Host shows the solved wall and per-team progress.
- Global checks pass.

**T10 Format: Chronology / Timeline** (M). Depends on: T01, T02.
Acceptance:
- Logic tests: perfect order 5; one out of place 3; two out 1; reversed 0; an order that is not a permutation of the items is refused; initial order is never the correct order; `toPublic` has labels only, no dates.
- `/dev`: Team can reorder by touch drag and by up/down buttons, with "Earliest" and "Latest" markers; Display shows the items (unordered) during play and the correct order with dates at reveal, plus each team's score; Host shows the correct order and each team's order.
- Global checks pass.

**T11 Format: Map pinpoint / Pin Drop** (L). Depends on: T01, T02.
Acceptance:
- Logic tests: distance banding at each boundary; no pin scores 0; invalid coordinates refused; `toPublic` has prompt and view only.
- `MapCanvas` round-trip test: projecting a coordinate and inverting it returns the same point within 0.01 degrees for both the `australia` and `world` views.
- `/dev`: Team can tap to place and drag to adjust a pin on an unlabelled map at 360 px wide, with the pin drawn above the finger while dragging; Display shows the prompt and map, and at reveal the target, every team's pin, and distances; Host shows the target and a table of team distances and points.
- Works with the network disconnected.
- Global checks pass.

### Wave D (three workers in parallel)

**T12 Host console** (L). Depends on: T03, T04, T05.
Acceptance: everything in 4.1 works against the real server; a host can run the demo night start to finish using only the primary button; overriding a marking and adjusting a score change totals immediately; Space/right arrow advances but not while a text field has focus; a destructive action (remove team, reset) asks for confirmation. Global checks pass.

**T13 Venue display** (M). Depends on: T03, T04, T05.
Acceptance: every phase in 3.3 has a layout that fills 1920 × 1080 with no scrollbars and stays legible at 1280 × 720; body text is at least 40 px at 1080p; the lobby QR opens `/play?room=SQUIZ` on a phone on the same network; the leaderboard shows shared ranks for ties; a dropped connection shows "Reconnecting" and recovers. Global checks pass.

**T14 Team controller** (M). Depends on: T03, T04, T05.
Acceptance: everything in 4.3 works; joining with a taken name gives a clear message; refreshing mid-question returns to the same team and answer; after locking, inputs are disabled; the away signal fires when the tab is hidden during an open question and not otherwise; layout works at 360 × 640 with the on-screen keyboard open (Lock in button remains reachable). Global checks pass.

### Wave E (two workers in parallel, then one)

**T15 Bots and end-to-end test** (M). Depends on: T12, T13, T14 (and all formats).
`scripts/bots.ts` plus `tests/e2e.test.ts`, which starts the server with clock scale 0.05, runs a scripted host and four bot teams through the real demo night, and checks the final totals.
Acceptance: `npm run bots -- --teams 4` joins four named teams that answer every format with a spread of results; the end-to-end test passes three runs in a row; any integration bug found is fixed in coordination with the owning task's files via the orchestrator. Global checks pass.

**T16 README, demo script and run docs** (S). Depends on: T12, T13, T14.
Acceptance: `README.md` covers what SquizQuiz is, how to run, how phones join, environment variables and troubleshooting (firewall, Wi-Fi isolation); `docs/demo-script.md` is a step-by-step 10-minute walkthrough with what to say at each step; a person who has not seen the project can follow the README to a running demo.

**T17 Demo rehearsal and fix sweep** (M, last, one worker). Depends on: T15, T16.
Run the full demo on real hardware: laptop as host, a TV or second window as display, at least one iPhone (Safari) and one Android phone (Chrome), plus bots.
Acceptance: the demo night completes with no manual recovery; every item on the checklist in section 8.4 passes; all fixes keep global checks green; remaining issues are listed in the README under "Known limitations".

---

## 8. How to run locally

### 8.1 Development

```powershell
cd C:\Users\user\Documents\trivia
npm install
npm run dev
```

- Landing page: `http://localhost:5173`
- Host console: `http://localhost:5173/host` (PIN `2468` unless changed)
- Venue display: `http://localhost:5173/display` (drag to the TV, press F11)
- Teams: scan the QR on the display, or open `http://<laptop-LAN-IP>:5173/play` and enter room code `SQUIZ`
- Fake teams: `npm run bots -- --teams 4` in a second terminal
- Format playground: `http://localhost:5173/dev`

### 8.2 Demo mode (one port, built client)

```powershell
npm run build
npm start
```

Everything is then on `http://<laptop-LAN-IP>:3000`.

### 8.3 Settings (`.env`, all optional)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | 3001 in dev, 3000 with `--prod` | Server port |
| `SQUIZ_ROOM_CODE` | `SQUIZ` | Room code shown on the display |
| `SQUIZ_HOST_PIN` | `2468` | Host console PIN |
| `SQUIZ_CLOCK_SCALE` | `1` | Multiplies all clocks (`0.5` for a quick run-through) |
| `SQUIZ_PUBLIC_URL` | LAN address | Join URL to show if using a tunnel or custom hostname |

### 8.4 Checks

- `npm test`, `npm run typecheck`.
- Manual smoke checklist (used by T17): two phones join by QR; a phone survives a refresh mid-question; each of the five formats can be answered on a phone and reveals correctly on the display; a late answer is refused; host override changes the leaderboard; restarting the server mid-night resumes the same question; the display shows no answer before reveal.

### 8.5 Venue notes

- Windows will ask to allow Node through the firewall on first run; allow it for private networks.
- Phones and laptop must be on the same network. Many pub guest networks block device-to-device traffic; if phones cannot load the page, use a phone hotspot or a tunnel and set `SQUIZ_PUBLIC_URL`.

---

## 9. Explicit non-goals

- No survey, opinion, "Family Feud" or room-consensus formats, as the main product or as filler.
- No accounts, sign-in, payments, subscriptions, venue CRM or multi-tenant anything. One host PIN and one room.
- No database and no cloud deployment. In-memory state with a local snapshot file.
- No multiple simultaneous rooms, no room creation UI.
- No question authoring UI. Content is a TypeScript file.
- No host network, scheduling, or content distribution.
- No audio or video questions, image rounds or buzzer/fastest-finger rounds.
- No naming-the-connection scoring on The Wall, no tiebreaker round, no pinch-zoom or state borders on the map.
- No per-player phones within a team; one controller per table.
- No automatic cheat penalties, device lockdown or phone banning. The away signal is information for the host only.
- No accessibility audit, internationalisation or native apps (basic contrast and touch-target care still applies).
- No browser end-to-end test framework; engine tests, a socket-level end-to-end test and a manual checklist cover the prototype.
- No commits by workers. The orchestrator handles git.

---

## 10. Risks and assumptions

| Risk or assumption | Effect | Mitigation |
|---|---|---|
| Pub Wi-Fi isolates devices, or the Windows firewall blocks Node | Phones cannot join | Hotspot or tunnel with `SQUIZ_PUBLIC_URL`; firewall note in README; rehearse in T17. |
| Several dependencies are on recent major versions (Vite 8, TypeScript 7, Vitest 5, Zod 4, Express 5) | APIs may differ from what a worker remembers | Workers read the installed version's docs; T00 pins versions in the lockfile; no router or state library to limit surface. |
| T01 is a single point of failure for nine parallel tasks | A weak contract causes rework across Wave C | Strongest worker; orchestrator reviews T01 against sections 3 and 4 before Wave C; later contract changes go through the orchestrator only. |
| Sample content was drafted from memory | A wrong "fact" undermines a knowledge-first brand | T06 must verify every fact against two sources. |
| "Phone-proof" means resistant, not immune | A fast second phone or voice assistant can still beat some classic questions | Keep classic questions two-step; lean the night toward Slow Reveal, Wall, Timeline and Pin Drop; describe it honestly in demo copy. |
| Fuzzy answer matching will sometimes be wrong | Unfair marks | Host marking review with grouped answers and one-tap override. |
| Finger precision on a phone map (about 150 km on an Australia-wide view) | Pin Drop feels unfair | Distance bands sized to the view; pin offset above the finger; regional views instead of zoom. |
| Wall content with more than one valid solution | Disputes on the night | Author writes a uniqueness argument (5.3); validator checks structure only. |
| Longest-run scoring for Timeline is less obvious than "right slot" scoring | Teams may not understand their score | Round intro states it as "all in order 5, one out 3, two out 1"; scoring is one pure function and easy to swap. |
| In-memory single process | A crash loses live sockets | Snapshot file plus automatic reconnect; restart resumes the night. |
| Screen wake lock needs HTTPS | Phones may sleep on plain LAN HTTP | Reconnect restores state; note in README. |
| "SquizQuiz" is a working name and has not been checked for trademark conflicts (there is an Australian news brand called The Squiz) | Possible rename | All brand strings live in `src/shared/brand.ts`; check before any public launch. |
| Assumption: one demo room, up to about 30 teams, one controller per team | Design is not sized beyond this | Stated in non-goals. |
| Assumption: the repo stays named `trivia`; the npm package is `squizquiz` | None | Rename later if wanted. |
