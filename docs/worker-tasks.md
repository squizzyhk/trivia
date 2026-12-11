# SquizQuiz — Worker Task Board

Read [`prototype-plan.md`](./prototype-plan.md) first. Section 7 of the plan has the full description and acceptance criteria for each task; this file is the pick-up board and the file ownership map.

## Rules for every worker

1. Edit only the files your task owns (table below). If you need a change in a file you do not own, ask the orchestrator; do not edit it yourself.
2. Frozen files change only through the orchestrator once their creating task is done: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `src/shared/brand.ts`, `src/shared/types.ts`, `src/shared/protocol.ts`, `src/shared/formats/contract.ts`, `src/shared/formats/index.ts`, `src/client/formats/contract.ts`, `src/client/formats/registry.tsx`, `src/client/App.tsx`.
3. Do not add dependencies. T00 installs everything. If something is missing, ask the orchestrator.
4. The product name is **SquizQuiz**. Never hard-code it; import from `src/shared/brand.ts`.
5. `src/shared` imports nothing from `src/server` or `src/client`. Use relative imports, no path aliases.
6. No survey, opinion or room-consensus mechanics anywhere.
7. Before reporting done: `npm run typecheck` and `npm test` pass, and your task's acceptance criteria in plan section 7 are met. Report what you verified and anything you could not.
8. Do not commit, push or create branches. The orchestrator handles git.
9. Several dependencies are on recent major versions (Vite 8, TypeScript 7, Vitest 5, Zod 4, Express 5). Check the installed version's documentation instead of relying on memory.

## Order

| Wave | Tasks (parallel within a wave) | Starts when |
|---|---|---|
| A | T00 | now |
| B | T01, T02 | T00 done |
| C | T03, T04, T05, T06, T07, T08, T09, T10, T11 | T01 and T02 done and T01 reviewed by the orchestrator |
| D | T12, T13, T14 | T03, T04, T05 done |
| E | T15, T16 | Wave D and all formats done |
| F | T17 | T15 and T16 done |

Ordered task IDs: `T00 → T01, T02 → T03, T04, T05, T06, T07, T08, T09, T10, T11 → T12, T13, T14 → T15, T16 → T17`

## Tasks

| ID | Task | Size | Depends on | Owns (only these files) | Done when (summary) |
|---|---|---|---|---|---|
| T00 | Scaffold and tooling | S | none | `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `.env.example`, `public/**`, `src/client/main.tsx`, initial `src/client/styles.css`, initial `src/server/index.ts` | `npm run dev` shows a "SquizQuiz" page with a working `/api/health` proxy; build and start work; all dependencies installed |
| T01 | Contracts, stubs and `/dev` playground | L | T00 | Frozen files in rule 2 (except T00's); `src/shared/formats/*/types.ts` (initial); stub versions of every file owned by T03, T05, T06 (placeholder night), T07 to T14; `src/client/surfaces/dev/**` | App compiles with five routes; `/dev` renders stub formats; every signature later tasks need is final and documented |
| T02 | Shared utilities | S | T00 | `src/shared/util/**` | Answer matching, distance, seeded shuffle, longest increasing subsequence and clock maths implemented and tested |
| T03 | Engine core | L | T01, T02 | `src/shared/engine/**` | Full night runs through `reduce` in a test; late and invalid answers refused; no-leak test passes |
| T04 | Server | M | T01 | `src/server/**` | Host, display and teams connect and get the right views; PIN and role checks; reconnect; snapshot restore |
| T05 | Client shell, brand, components | M | T01 | `src/client/lib/**`, `src/client/components/**`, `src/client/styles.css`, `src/client/surfaces/home/**` | `useRoom` reconnects on its own; countdown, QR, leaderboard and landing page work on phone and TV sizes |
| T06 | Demo content and validator | M | T01 | `src/shared/content/**`, `docs/content-guide.md` | Demo night from plan 5.3 in place, every fact verified against two sources, validator tests pass |
| T07 | Format: Classic (Quick Squiz) | M | T01, T02 | `src/shared/formats/classic/**`, `src/client/formats/classic/**` | Rules tested; Team, Display, Host work in `/dev` |
| T08 | Format: Progressive clues (Slow Reveal) | M | T01, T02 | `src/shared/formats/clues/**`, `src/client/formats/clues/**` | 5-3-2-1 lock-in tested; one attempt only; works in `/dev` |
| T09 | Format: Connecting wall (The Wall) | L | T01, T02 | `src/shared/formats/wall/**`, `src/client/formats/wall/**` | Guess, lives, auto-complete and scoring tested; no group data before reveal; works in `/dev` at 360 px |
| T10 | Format: Chronology (Timeline) | M | T01, T02 | `src/shared/formats/chrono/**`, `src/client/formats/chrono/**` | 5/3/1/0 scoring tested; drag and buttons both reorder; works in `/dev` |
| T11 | Format: Map pinpoint (Pin Drop) | L | T01, T02 | `src/shared/formats/map/**`, `src/client/formats/map/**` | Distance bands tested; offline unlabelled map; pin drop and reveal work in `/dev` |
| T12 | Host console | L | T03, T04, T05 | `src/client/surfaces/host/**` | Demo night runs start to finish from the primary button; overrides and adjustments work |
| T13 | Venue display | M | T03, T04, T05 | `src/client/surfaces/display/**` | Every phase has a full-screen TV layout; QR join works; no answers before reveal |
| T14 | Team controller | M | T03, T04, T05 | `src/client/surfaces/team/**` | Join, answer every format, survive refresh, away signal, usable at 360 × 640 |
| T15 | Bots and end-to-end test | M | T12, T13, T14, T07 to T11 | `scripts/**`, `tests/**` | Four bots play the whole demo night; end-to-end test passes three runs in a row |
| T16 | README, demo script, run docs | S | T12, T13, T14 | `README.md`, `docs/demo-script.md` | A newcomer can follow the README to a running demo; 10-minute demo script written |
| T17 | Demo rehearsal and fix sweep | M | T15, T16 | Any file, one worker, coordinated by the orchestrator | Full demo on laptop, TV, iPhone and Android with no manual recovery; checklist in plan 8.4 passes |

## Stub hand-over

T01 creates working stubs of files that a later task owns, so the app always compiles. From the moment T01 is done, the later task is the only owner of those files and replaces the stub. Keep the exported names and signatures T01 defined; if one is wrong, raise it with the orchestrator so the change is made once for everyone.

## Shared reference

- Room code for the demo: `SQUIZ`. Host PIN: `2468`. Fictional venue: The Squiz Arms. Night title: SquizQuiz Demo Night.
- Round names: Quick Squiz, Slow Reveal, The Wall, Timeline, Pin Drop.
- Bot team names: Quizzy Rascals, Les Quizerables, Agatha Quiztie, The Squizzards.
- Format playground for verifying a format without the server: `http://localhost:5173/dev`.
