# SquizQuiz — 10-Minute Host Demo Script

**Night:** SquizQuiz Demo Night · **Venue:** The Squiz Arms  
**Tagline:** *"No Googling. Just knowing."*  
**Room code:** `SQUIZ` · **Host PIN:** printed in the server terminal  
**Rounds:** 5 · **Questions:** 11 · **Maximum score:** 47 points

---

## Timing & Pacing Plan

At default `1×` clocks, the 11 questions total 11 minutes 25 seconds of question time, before introductions, marking, and reveals. To deliver a **10-minute live demo**, pick one of these setups:

- **Recommended (`SQUIZ_CLOCK_SCALE=0.5`):** halves every timer (about 5 minutes 43 seconds of question time).
- **Standard clocks (`1×`) + manual pacing:** keep full clocks and press **Lock answers** (or **Next clue** / **End stage now**) as soon as your demo tables lock in.

| Block | Time | Segment | Phone-proof highlight |
|---|---|---|---|
| Pre-flight | −2:00 | Boot server, TV & Host | Offline-ready, single laptop |
| 0 | 0:00 – 1:30 | Lobby & Pitch | QR join, no app, knowledge-only promise |
| 1 | 1:30 – 3:15 | Round 1: Quick Squiz (3 Qs) | Eyes-up phones, hidden until clock starts, two-step recall, grouped marking review, away signal |
| 2 | 3:15 – 5:15 | Round 2: Slow Reveal (2 Qs) | 5-3-2-1 speed scoring, single blind lock-in |
| 3 | 5:15 – 7:15 | Round 3: The Wall (1 Q) | Synthesis, red herrings, 4 lives, zero client leaks |
| 4 | 7:15 – 8:30 | Round 4: Timeline (2 Qs) | 5-item ordering beats lookup, fair longest-run scoring |
| 5 | 8:30 – 9:45 | Round 5: Pin Drop (3 Qs) | Offline unlabelled map, two-step geography, distance bands |
| Wrap | 9:45 – 10:00 | Final Podium & Q&A | Podium reveal, reconnect resilience, instant reset |

---

## Pre-Flight Checklist (2 minutes before)

1. Start SquizQuiz with half-speed clocks for a 10-minute showcase:
   - Set `SQUIZ_CLOCK_SCALE=0.5` in `.env` (or `$env:SQUIZ_CLOCK_SCALE="0.5"` in PowerShell) and run `npm run dev` (or `npm run build` then `npm start`).
2. Read the host PIN from the local console banner and confirm the room and LAN join URL.
3. Open `/display` on the TV / projector / second monitor and press **F11** (full-screen).
4. Open `/host` on your laptop and unlock with Room **`SQUIZ`** and the printed PIN.
5. *(Optional for solo demos)* Run `npm run bots -- --teams 4` in a second terminal so four bot teams play alongside any real phones.
6. Confirm the room is in **Lobby** (if reusing from a prior run, click **Reset night**).

> **Host tip:** You can run the entire night with one key — **Space** or **→ (Right Arrow)** triggers the big gold primary button (and is safely ignored whenever a text box or confirmation modal is open).

---

## 0:00 – 1:30 · Lobby & Pitch

**On screen:** `/display` shows the SquizQuiz logo, tagline (*"No Googling. Just knowing."*), scannable QR code, room code `SQUIZ`, and live team grid.

**What to do:**
1. Invite 1–4 people in the room to scan the QR code on `/display` with their phones (or open the printed URL) and enter a team name.
2. Watch their team cards pop onto the TV and the green online dots appear in the Host Console's **Teams & Live Totals** panel.

**What to say:**
> "This is **SquizQuiz** — Australian pub trivia built for people who actually know things. *No Googling. Just knowing.*  
> Most pub trivia nights have given up on hard knowledge and turned into opinion surveys or 'guess what the room thinks' because phones broke classic trivia. SquizQuiz doesn't ban phones — instead, every mechanic makes Googling pointless.  
> Scan the TV to join room **SQUIZ** — one phone per table, no app download. Everything runs off this laptop on local Wi-Fi, even if the venue internet drops out."

**Action:** Click **Start the night** (`Space` / `→`).

---

## 1:30 – 3:15 · Round 1: Quick Squiz (3 Classic Questions · 2 pts each)

**On screen:** Round 1 intro (*"Timed short answer — 2 points each, 30 seconds on the clock"* — 15 s at `0.5×`).

**What to say:**
> "Round 1 is **Quick Squiz** — classic timed short answer, but watch three phone-proof details right away."

**Action:** Click **First question**.

### Q1 — Sport (AFL + Netball)
- **Before starting clock (`question_ready`):**
  - Point at the TV: *"Notice the TV only shows **Question 1 of 3**. Nothing has been sent to the TV or the phones yet — nobody gets a head start while I finish talking."*
  - Click **Start clock**.
- **Prompt (read aloud):** *“At full strength, add the players on the field for one men’s AFL team to the players on court for one netball team. What is the total?”*
- **Answer:** **25** (`18 + 7`; accepts `25`, `twenty five`, `twenty-five`).
- **Point out while the clock runs:**
  - *"Look at your phone — it says **Eyes on the big screen** and gives you an answer box, not the question text. Nothing to copy-paste."*
  - *"And it's a two-step question: recall both numbers, then add them inside the clock. Drafts auto-save as you type, so whatever is on your screen when the clock hits zero counts."*
  - Mention that numeric answers require an exact match (`25` won't fuzzy-match `26`).
- **Action:** Let timer expire or click **Lock answers** → **Reveal answer** → **Next question**.

### Q2 — Science & Invention (Black Box)
- **Action:** Click **Start clock**.
- **Prompt:** *“David Warren helped develop the aircraft ‘black box’. What bright colour are commercial flight recorders usually painted for visibility?”*
- **Answer:** **Orange** (accepts bright / international / fluorescent / blaze / hi-vis orange).
- **Demo two host features here:**
  1. **Away signal (optional live gag):** ask one volunteer to briefly switch to their home screen or another tab while the clock is open. Point to `/host` showing `Away now` / `left the app ×1`: *"If someone ducks out of the app mid-question, I see it here — not an automatic penalty, just instant mic banter."*
  2. **Grouped Marking Review (`question_locked`):** before revealing, show `/host`. Submitted answers are grouped by normalised text with team counts. Explain that typos on 5+ character answers are fuzzy-matched automatically, and the host has one-tap **Accept +2** / **Reject 0** per group to settle edge cases in one second.
- **Action:** Click **Reveal answer** → **Next question**.

### Q3 — History & Geography (Queen Victoria's PM)
- **Action:** Click **Start clock**.
- **Prompt:** *"Which Australian state capital is named after the British Prime Minister who was in office when Queen Victoria came to the throne?"*
- **Answer:** **Melbourne** (Lord Melbourne, PM when Victoria acceded in June 1837).
- **What to say:** *"Again, two steps in your head — who was PM in 1837, and which state capital carries his name? Way faster to know than to search."*
- **Action:** Lock → **Reveal answer** → **Show scores**.
- **At `round_scores`:** *"Notice the leaderboard only appears on the pub TV between rounds to keep suspense — meanwhile the Host Console always tracks live totals."*
- **Action:** Click **Next round**.

---

## 3:15 – 5:15 · Round 2: Slow Reveal (2 Progressive-Clue Questions · 5-3-2-1)

**On screen:** Round 2 intro (*"Four clues hardest-first — lock in once for 5, 3, 2, or 1 point"*).

**What to say:**
> "Round 2 is **Slow Reveal**. Four clues drop one by one, hardest first. You get **one shot only**. Lock in on Clue 1 for 5 points, wait for Clue 2 for 3, Clue 3 for 2, or Clue 4 for 1. Even if someone tries to look up Clue 1, by the time they find it the clock has dropped to 3 or 2 — Googling literally costs you points. And once you lock in, you don't learn if you're right until the end."

**Action:** Click **First question** → **Start clock**.

### Q1 — Who am I? (**Phar Lap**)
- **Clue 1 (5 pts):** *"My name comes from a word for 'lightning' in the Zhuang and Thai languages."*
- **Clue 2 (3 pts):** *"I was born near Timaru, New Zealand, in 1926 and sold for just 160 guineas."*
- **Clue 3 (2 pts):** *"My heart is in Canberra, my hide is in Melbourne and my skeleton is in Wellington."*
- **Clue 4 (1 pt):** *"I am the chestnut racehorse who won the 1930 Melbourne Cup and died in California in 1932."*
- **Host notes:** Point at the TV stacking clues with the live point badge, and the lock-in strip ticking teams off without revealing their answers. On phones, the 5-3-2-1 ladder and **Lock in for X pts** button update automatically at each stage. Use **Next clue** early if all demo teams have already locked in.
- **Action:** After Clue 4 locks → **Reveal answer** (show teams' lock stage and points) → **Next question**.

### Q2 — What am I? (**Platypus**)
- **Action:** Click **Start clock**.
- **Clue 1 (5 pts):** *"When British naturalist George Shaw first described a specimen of me in 1799, he suspected a hoax and checked it for stitches."*
- **Clue 2 (3 pts):** *"I hunt with my eyes, ears and nostrils shut, finding prey by sensing electric fields."*
- **Clue 3 (2 pts):** *"Males of my kind carry a venomous spur on each hind leg."*
- **Clue 4 (1 pt):** *"I am the egg-laying, duck-billed mammal on Australia's 20-cent coin."*
- **Action:** Lock → **Reveal answer** → **Show scores** → **Next round**.

---

## 5:15 – 7:15 · Round 3: The Wall (1 Connecting Wall · 180 s / 90 s at 0.5× · Max 6 pts)

**On screen:** Round 3 intro (*"Sort 16 tiles into 4 connected groups of 4. 4 lives — 1 point per group, +2 to clear"*).

**What to say:**
> "Round 3 is **The Wall** — our flagship synthesis format. Sixteen words, four hidden groups of four, deliberate red herrings, and only **4 lives**. You can't Google a 16-word logic puzzle — you have to talk it out at the table. Finding your third group automatically completes the fourth for a +2 clear bonus. Lose all 4 lives and your wall freezes."

**Action:** Click **First question** → **Start clock**.

### The 16 Tiles & Solution (Host reference only)
| Group | Tiles | Traps / banter notes |
|---|---|---|
| **Parts of a book** | `PAGE`, `SPINE`, `JACKET`, `INDEX` | `PAGE` is also PM Sir Earle Page — forced here because only 4 tiles are book parts |
| **Explorers who charted Australia** | `COOK`, `FLINDERS`, `STURT`, `BASS` | `COOK`, `FLINDERS`, and `STURT` also name Australian universities |
| **Australian universities** | `DEAKIN`, `CURTIN`, `MONASH`, `BOND` | `DEAKIN` and `CURTIN` were also Prime Ministers |
| **Australian Prime Ministers** | `HOLT`, `FISHER`, `HUGHES`, `BARTON` | `BASS` and `FISHER` dangle a fake fishing category |

**Point out while teams play:**
- *"Every phone and the TV get the exact same shuffled grid with opaque IDs (`t0`–`t15`). Group memberships never leave the server before reveal — even opening browser DevTools won't leak a thing."*
- *"Watch the TV: it shows how many groups each table has solved, never which ones, so nobody can piggyback off another table."*
- If running short on time, let demo players try 2–3 guesses (ideally hitting one red herring to show the brief *"Not a group"* flash and life counter dropping), then click **Lock answers**.

**Action:** Lock → **Reveal answer** (walk through the red herrings as the 4 colour-coded groups appear on TV) → **Show scores** → **Next round**.

---

## 7:15 – 8:30 · Round 4: Timeline (2 Chronologies · 60 s / 30 s at 0.5× · Max 5 pts each)

**On screen:** Round 4 intro (*"Put 5 items in order, earliest first — all in order 5, one out 3, two out 1"*).

**What to say:**
> "Round 4 is **Timeline**. Five events on your phone — drag them or tap the **↑ / ↓** arrows to rank them from earliest to latest. Even if you slip one event out of place, our longest-run scoring doesn't punish every item after it: all in order is 5, one out of place is 3, two out is 1."

**Action:** Click **First question** → **Start clock**.

### Q1 — Australian Moments
- **Correct order:**
  1. Federation of Australia — **1901**
  2. Sydney Harbour Bridge opens — **1932**
  3. Melbourne hosts the Olympics — **1956**
  4. Decimal currency arrives — **1966**
  5. Sydney Opera House opens — **1973**
- **Action:** Lock → **Reveal answer** (show the dated timeline on TV and how phones highlight each team's longest in-order run) → **Next question**.

### Q2 — Year First Appeared
- **Action:** Click **Start clock**.
- **Correct order:**
  1. Vegemite — **1923**
  2. The Hills Hoist — **1945**
  3. The Tim Tam — **1964**
  4. Graeme Clark’s team implants Rod Saunders — **1978**
  5. Google Maps — **2005** *(fun host note: born in Sydney from Where 2 Technologies!)*
- **Action:** Lock → **Reveal answer** → **Show scores** → **Next round**.

---

## 8:30 – 9:45 · Round 5: Pin Drop (3 Map Pinpoints · 45 s / 22.5 s at 0.5× · Max 5 pts each)

**On screen:** Round 5 intro (*"Drop a pin on the unlabelled map — closer pins score up to 5 points"*).

**What to say:**
> "Last round: **Pin Drop**. Notice the map has **no city labels, no state borders, and zero internet dependency** — it's an offline vector outline. Tap to drop your pin, drag to fine-tune — the pin floats above your finger so your thumb never hides the coastline — then lock in."

**Action:** Click **First question** → **Start clock**.

### Q1 — Uluru *(Australia view)*
- **Prompt:** *"Drop your pin on Uluru."*
- **Bands:** ≤150 km = 5 · ≤400 km = 3 · ≤800 km = 2 · ≤1,500 km = 1.
- **Reveal highlight:** Point at the TV showing the target pin, distance rings, and every team's pin with exact great-circle distance in km.
- **Action:** Lock → **Reveal answer** → **Next question**.

### Q2 — Home Port of the AFL's Dockers *(Australia view)*
- **Action:** Click **Start clock**.
- **Prompt:** *"Drop your pin on the home port of the AFL's Dockers."*
- **Target:** **Fremantle**, WA (same Australia distance bands).
- **What to say:** *"Two steps again — link the Dockers to Fremantle, then find the mouth of the Swan River on a blank coastline."*
- **Action:** Lock → **Reveal answer** → **Next question**.

### Q3 — Pre-Sydney Summer Olympics *(World view)*
- **Action:** Click **Start clock**.
- **Prompt:** *"Drop your pin on the city that hosted the Summer Olympics immediately before Sydney."*
- **Target:** **Atlanta**, Georgia, USA (1996 Summer Olympics).
- **Bands:** ≤750 km = 5 · ≤1,500 km = 3 · ≤3,000 km = 2 · ≤5,000 km = 1.
- **Action:** Lock → **Reveal answer** → **Show scores**.

---

## 9:45 – 10:00 · Final Podium & Wrap-Up

**Action:** Click **Finish night**.

**On screen:** `/display` switches to the **Final Podium** and full standings with *"Thanks for playing SquizQuiz"* and *"No Googling. Just knowing."*

**What to say:**
> "That's a full five-round SquizQuiz night in ten minutes — five completely different knowledge formats, zero opinion fillers, zero internet required, and built from the ground up so knowing beats Googling.  
> If you want to test any edge cases, try refreshing a phone mid-question — it reconnects straight back to the same team — or I can pause clocks, add 10 seconds, adjust a score, or hit **Reset night** with **Keep joined teams** checked and run it again right now."

---

## Optional 30-Second Q&A Demos (if asked)

- **Phone reconnect / Wi-Fi drop:** refresh a joined phone browser on `/play` — `localStorage` restores the team and its current question state automatically.
- **Server crash resilience:** stop and restart the server mid-night — `.data/room-SQUIZ.json` reloads the room at the exact same question and scores.
- **Offline format sandbox:** open `/dev` in any browser tab to inspect all five formats side by side (Team + Display + Host) without a live room.
- **Host overrides & adjustments:** show `−1` / `+1` and `Adjust` (with audit note) in the Host Console's **Teams & Live Totals** panel updating rankings immediately.
