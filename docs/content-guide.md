# SquizQuiz — Content Authoring & Fact-Verification Guide

SquizQuiz is a **phone-proof, knowledge-based** pub trivia night ("No Googling. Just knowing."). Every question must reward recall, deduction, and synthesis — never opinion, luck, or "what does the room think".

---

## 1. Content rules for writers

1. **One defensible answer.** Every question has a single unambiguous factual answer verified against **at least two independent reliable sources** (government archives, museums, national libraries, official rulebooks, peer-reviewed papers, or primary records).
2. **Knowledge only — no surveys or opinions.** Never write "what is the room's favourite…", "Family Feud"-style consensus guesses, or subjective rankings.
3. **Prefer two-step and synthesis questions.** A single copy-pasteable phrase loses to a fast phone; two-step links (e.g. *AFL field count + netball court count*, *city that hosted the Olympics before Sydney*) force recall and reasoning inside the clock.
4. **Australian flavour without requiring niche local trivia.** Mix Australian history, sport, science, and geography with general world knowledge so mixed tables all have ways in.
5. **Format-specific authoring rules:**
   - **Quick Squiz (`classic`):** Keep prompts concise for a TV screen at 8 metres. Include sensible spelling and wording variants in `accepted` (fuzzy matching handles minor typos on answers of 5+ characters, but numeric answers are matched strictly). Always supply a `hostNote` so the host can adjudicate edge cases immediately.
   - **Slow Reveal (`clues`):** Order clues strictly hardest-first (`values: [5, 3, 2, 1]`). Clue 1 (5 points) must be genuinely gettable by a specialist without being a giveaway search string; Clue 4 (1 point) should make the answer clear to most tables.
   - **The Wall (`wall`):** Exactly 4 groups of 4 unique tiles (16 tiles total). Red herrings are encouraged, **provided the full 16-tile partition has exactly one valid solution**. Because `validateNight` can only check structural invariants, every wall must include a written **uniqueness argument** (see §3 below).
   - **Timeline (`chrono`):** At least 4 items (demo default: 5). Every item must have a strictly unique `sortValue` (no ties). Use opaque string `id` values (e.g. `federation`, never `item-1`) so IDs never leak ordering.
   - **Pin Drop (`map`):** Choose `view` (`australia`, `world`, or explicit `{ bounds }`) and distance bands sized for finger precision on a 360 px phone screen (bands must be strictly ascending in `maxKm` and strictly descending in `points`). Never include coordinates or region giveaways in the prompt unless intentional.
6. **Run the structural validator.** Every night definition must pass `validateNight(night)` in `src/shared/content/validate.ts` with zero issues before shipping.

---

## 2. Corrections & tightenings applied to the §5.3 draft

The prototype plan (§5.3) drafted the demo night from memory. Fact-checking every item against two reliable sources surfaced the following adjustments (all other facts were confirmed accurate):

| Question | Draft in §5.3 | Adjustment applied in `demo-night.ts` | Reason |
|---|---|---|---|
| **R1 Q2** (`q1-classic-2`, Black box) | Answer `Orange` with no variant list or regulatory caveat | Ask for the usual colour, accept common variants, and note the regulatory allowance | Bright orange is typical. US **14 CFR § 25.1459(d)(1)** permits either bright orange or bright yellow. |
| **R2 Q2** (`q2-clues-2`, Platypus Clue 1) | *"When a specimen of me first reached Britain in 1799, naturalist George Shaw suspected a hoax and checked it for stitches."* | Tightened to *"When British naturalist George Shaw first described a specimen of me in 1799, he suspected a hoax and checked it for stitches."* | Captain John Hunter dispatched the first pelt and sketch from NSW in **1798** (reaching Britain in 1798/1799); George Shaw published the first formal scientific description in *The Naturalist's Miscellany* (Vol. 10, Plate 385) in **June 1799**. Referring to Shaw's 1799 description removes any arrival-date ambiguity while keeping the clue unchanged in difficulty. |
| **R4 Q2** (`q4-chrono-2`, Hills Hoist) | Year `1945` with no context on earlier rotary hoists | Retained `1945` for *The Hills Hoist* and documented the distinction in `hostNote` | Earlier rotary clothes hoists existed (e.g. Gilbert Toyne's 1911/1925 designs), while Lance Hill specifically began manufacturing the **Hills Hoist** in Adelaide in **1945** (forming the Hills Hoists partnership with Harold Ling in 1946). The prompt asks specifically for *The Hills Hoist*, so `1945` is unambiguous. |

---

## 3. Round 3 Wall — Uniqueness proof (`q3-wall`)

**Groups:**
- **G1 — Australian Prime Ministers:** `HOLT`, `FISHER`, `HUGHES`, `BARTON`
- **G2 — Australian universities:** `DEAKIN`, `CURTIN`, `MONASH`, `BOND`
- **G3 — Explorers who charted Australia:** `COOK`, `FLINDERS`, `STURT`, `BASS`
- **G4 — Parts of a book:** `PAGE`, `SPINE`, `JACKET`, `INDEX`

### 3.1 Full 16 × 4 membership matrix

Each tile is tested against all four categories (`YES` = valid member; `—` = not a member):

| Tile | Australian PM | Australian university | Explorer who charted Australia | Part of a book |
|---|---|---|---|---|
| **HOLT** | **YES** (Harold Holt) | — | — | — |
| **FISHER** | **YES** (Andrew Fisher) | — *(library at USyd, not a university)* | — | — |
| **HUGHES** | **YES** (Billy Hughes) | — | — | — |
| **BARTON** | **YES** (Edmund Barton) | — | — | — |
| **DEAKIN** | YES *(Alfred Deakin — red herring)* | **YES** (Deakin University) | — | — |
| **CURTIN** | YES *(John Curtin — red herring)* | **YES** (Curtin University) | — | — |
| **MONASH** | — *(Sir John Monash, general/engineer)* | **YES** (Monash University) | — | — |
| **BOND** | — *(Alan Bond, businessman)* | **YES** (Bond University) | — | — |
| **COOK** | YES *(Joseph Cook — red herring)* | YES *(James Cook Univ. — red herring)* | **YES** (Capt. James Cook) | — |
| **FLINDERS** | — | YES *(Flinders Univ. — red herring)* | **YES** (Matthew Flinders) | — |
| **STURT** | — | YES *(Charles Sturt Univ. — red herring)* | **YES** (Charles Sturt) | — |
| **BASS** | — | — | **YES** (George Bass) | — |
| **PAGE** | YES *(Sir Earle Page — red herring)* | — | — | **YES** |
| **SPINE** | — | — | — | **YES** |
| **JACKET** | — | — | — | **YES** |
| **INDEX** | — | — | — | **YES** |

### 3.2 Elimination proof of unique exact cover

1. **Parts of a book is forced first.** Across all 16 tiles, only four can be parts of a book: `{PAGE, SPINE, JACKET, INDEX}`. (Note: *bond* is a grade of paper, not a structural part of a book.) Therefore `PAGE` — despite also naming Prime Minister Sir Earle Page — **must** belong to *Parts of a book*.
2. **Explorers who charted Australia is forced second.** Across all 16 tiles, only four name explorers who charted Australia (coasts or major inland river systems): `{COOK, FLINDERS, STURT, BASS}`. Therefore `COOK` (despite PM Joseph Cook and James Cook University), `FLINDERS` (despite Flinders University), and `STURT` (despite Charles Sturt University) **must** belong to *Explorers who charted Australia*.
3. **Australian universities is forced third.** With `{COOK, FLINDERS, STURT}` assigned to explorers, only four remaining tiles name Australian universities (verified against Universities Australia's full member list): `{DEAKIN, CURTIN, MONASH, BOND}`. Therefore `DEAKIN` and `CURTIN` (despite PMs Alfred Deakin and John Curtin) **must** belong to *Australian universities*.
4. **Australian Prime Ministers takes the remaining four tiles.** Only `{HOLT, FISHER, HUGHES, BARTON}` remain, and all four were Australian Prime Ministers (and belong to no other group).
5. **Thematic red herrings without a valid 4-tile group:** `BASS` and `FISHER` suggest fishing (only 2 tiles); `MONASH`, `DEAKIN`, `CURTIN`, `HOLT`, `BARTON` include suburbs/highways, none forming a competing valid 4×4 cover of all 16 tiles.

Hence the 4×4 partition is **provably unique**.

---

## 4. Fact-verification ledger (Demo Night — two reliable sources per fact)

Every fact in `src/shared/content/demo-night.ts` was checked against at least two independent reliable sources (verified December 2026).

### Round 1 — Quick Squiz

| ID | Fact verified | Source 1 | Source 2 |
|---|---|---|---|
| `q1-classic` | AFL team has **18** players on the field | AFL, *Laws of Australian Football* (2026 edition, Law 5.1): <https://resources.afl.com.au/afl/document/2026/02/13/8676d880-481a-4211-a479-305f138ce8b6/Laws-of-Australian-Football-Final-13-February-2026-.pdf> | Wikipedia / encyclopedic reference, *Australian rules football* ("two teams of 18 players on an oval field"): <https://en.wikipedia.org/wiki/Australian_rules_football> |
| `q1-classic` | Netball team has **7** players on court (`18 + 7 = 25`) | World Netball, *Netball Explained* ("two teams of seven players each"): <https://netball.sport/game/netball-explained/> | World Netball, *The Rules of Netball* (2024 Edition): <https://netball.sport/game/the-rules-of-netball/> |
| `q1-classic-2` | "Black box" flight recorder invented by Australian scientist **David Warren** (1953) | Defence Science and Technology Group (Australian Dept. of Defence), *Black box flight recorder*: <https://www.dst.defence.gov.au/innovation/black-box-flight-recorder> | Wikipedia, *David Warren (inventor)* (citing Aeronautical Research Laboratories / DSTG records): <https://en.wikipedia.org/wiki/David_Warren_(inventor)> |
| `q1-classic-2` | Bright **orange** is the usual flight recorder colour | Electronic Code of Federal Regulations (FAA), *14 CFR § 25.1459(d)(1) — Flight data recorders* ("Be either bright orange or bright yellow"): <https://www.ecfr.gov/current/title-14/chapter-I/subchapter-C/part-25/subpart-F/subject-group-ECFR73100783cc04b2d/section-25.1459> | NTSB CVR/FDR overview: <https://www.ntsb.gov/news/Pages/cvr_fdr.aspx> |
| `q1-classic-3` | **Melbourne** named after British PM **William Lamb, 2nd Viscount Melbourne**, PM when Queen Victoria acceded in **1837** | UK Government (`GOV.UK`), *Past Prime Ministers — William Lamb, 2nd Viscount Melbourne* (in office 1834, 1835–1841; "The city of Melbourne in Australia is named after him"): <https://www.gov.uk/government/history/past-prime-ministers/william-lamb-2nd-viscount-melbourne> | The Royal Household (`royal.uk`), *Victoria (r. 1837–1901)* ("On William IV's death in 1837, she became Queen... her first Prime Minister, Lord Melbourne"): <https://www.royal.uk/encyclopedia/victoria-r-1837-1901> |

### Round 2 — Slow Reveal

| ID | Fact verified | Source 1 | Source 2 |
|---|---|---|---|
| `q2-clues` | **Phar Lap** — name from Zhuang/Thai word for "lightning" (*ฟ้าแลบ*), born near Timaru NZ (1926), sold for 160 guineas, won 1930 Melbourne Cup, died California 5 Apr 1932; heart in Canberra, hide in Melbourne, skeleton in Wellington | Museum of New Zealand Te Papa Tongarewa, *Phar Lap's Skeleton* (Object 70426 — confirms Timaru 1926, 160 guineas, Thai "lightning", chestnut, 1930 Melbourne Cup, died 5 Apr 1932, heart in Canberra, hide in Melbourne Museum, skeleton at Te Papa Wellington): <https://collections.tepapa.govt.nz/object/70426> | Wikipedia, *Phar Lap* (citing Museums Victoria on Aubrey Ping / Zhuang & Thai *ฟ้าแลบ* etymology and National Museum of Australia heart exhibition): <https://en.wikipedia.org/wiki/Phar_Lap> |
| `q2-clues-2` | **Platypus** — George Shaw first described a specimen in **1799** and suspected a hoax/stitches; hunts with eyes, ears and nostrils closed using electroreception; males have venomous hind-leg spurs; egg-laying mammal on Australia's 20c coin | The Australian Museum, *Platypus (Ornithorhynchus anatinus)* (confirms egg-laying monotreme, early European hoax doubt, closes eyes/ears/nostrils underwater, bill electro-receptors, male venomous ankle spurs): <https://australian.museum/learn/animals/mammals/platypus/> | NSW Dept. of Climate Change, Energy, the Environment and Water, *Platypus* (monotreme, male venomous hind-leg spurs): <https://www.environment.nsw.gov.au/topics/animals-and-plants/native-animals/native-animal-facts/land-mammals/platypus> — plus Brian K. Hall, *"The Paradoxical Platypus"*, *BioScience* 49(3):211–218 (1999), DOI `10.2307/1313511` (Hunter 1798 / Shaw 1799 description), and Wikipedia *Australian twenty-cent coin* (Stuart Devlin platypus reverse, introduced 14 Feb 1966): <https://en.wikipedia.org/wiki/Australian_twenty-cent_coin> |

### Round 3 — The Wall

| ID | Fact verified | Source 1 | Source 2 |
|---|---|---|---|
| `q3-wall` | **Australian Prime Ministers**: Edmund Barton (1901–03), Andrew Fisher (1908–09, 1910–13, 1914–15), William Hughes (1915–23), Harold Holt (1966–67); red herrings Deakin, Cook, Page, Curtin | National Archives of Australia, *Australia's prime ministers*: <https://www.naa.gov.au/explore-collection/australias-prime-ministers> | Australian Dictionary of Biography (ANU), e.g. *Sir Edmund Barton*: <https://adb.anu.edu.au/biography/barton-sir-edmund-toby-71> & Wikipedia *List of prime ministers of Australia*: <https://en.wikipedia.org/wiki/List_of_prime_ministers_of_Australia> |
| `q3-wall` | **Australian universities**: Deakin, Curtin, Monash, Bond (plus red herrings James Cook, Flinders, Charles Sturt; and confirming Holt/Fisher/Hughes/Barton/Bass are *not* Australian universities) | Universities Australia, *Our Universities* (official member list): <https://universitiesaustralia.edu.au/our-universities/> | TEQSA National Register of Higher Education Providers: <https://www.teqsa.gov.au/national-register> |
| `q3-wall` | **Explorers who charted Australia**: James Cook (east coast, 1770), Matthew Flinders (first inshore circumnavigation, 1801–03), Charles Sturt (Murrumbidgee/Darling/Murray river systems, 1828–30), George Bass (south-east coast & Bass Strait, 1797–99) | Australian Dictionary of Biography (ANU): <https://adb.anu.edu.au/biography/cook-james-1917>, <https://adb.anu.edu.au/biography/flinders-matthew-2050>, <https://adb.anu.edu.au/biography/sturt-charles-2712>, <https://adb.anu.edu.au/biography/bass-george-1748> | Wikipedia biographical articles (*James Cook*, *Matthew Flinders*, *Charles Sturt*, *George Bass*) |
| `q3-wall` | **Parts of a book**: page, spine, jacket, index | Standard English lexicography & bookbinding terminology (Oxford English Dictionary / Merriam-Webster) | Wikipedia, *Book design* / *Bookbinding* |

### Round 4 — Timeline

| ID | Fact verified | Source 1 | Source 2 |
|---|---|---|---|
| `q4-chrono` | **Federation of Australia — 1901** (1 January 1901) | Parliamentary Education Office, *The Federation of Australia*: <https://peo.gov.au/understand-our-parliament/history-of-parliament/federation/the-federation-of-australia> | Wikipedia, *Federation of Australia*: <https://en.wikipedia.org/wiki/Federation_of_Australia> |
| `q4-chrono` | **Sydney Harbour Bridge opens — 1932** (19 March 1932) | NSW Government, *Sydney Harbour Bridge*: <https://www.nsw.gov.au/visiting-and-exploring-nsw/locations-and-attractions/sydney-harbour-bridge> | Wikipedia, *Sydney Harbour Bridge*: <https://en.wikipedia.org/wiki/Sydney_Harbour_Bridge> |
| `q4-chrono` | **Melbourne hosts the Olympics — 1956** (22 Nov – 8 Dec 1956) | Australian Olympic Committee, *Melbourne 1956*: <https://www.olympics.com.au/games/melbourne-1956/> | Wikipedia, *1956 Summer Olympics*: <https://en.wikipedia.org/wiki/1956_Summer_Olympics> |
| `q4-chrono` | **Decimal currency arrives — 1966** (14 February 1966) | Reserve Bank of Australia, *History of Australian Banknotes — Decimal Currency*: <https://banknotes.rba.gov.au/australias-banknotes/history/> | Wikipedia, *Australian dollar* ("introduced as a decimal currency on 14 February 1966"): <https://en.wikipedia.org/wiki/Australian_dollar> |
| `q4-chrono` | **Sydney Opera House opens — 1973** (20 October 1973) | Sydney Opera House, *Our Story*: <https://www.sydneyoperahouse.com/our-story> | Wikipedia, *Sydney Opera House*: <https://en.wikipedia.org/wiki/Sydney_Opera_House> |
| `q4-chrono-2` | **Vegemite — 1923** (first sold 25 October 1923; developed by Cyril Callister) | Vegemite Heritage, *The Vegemite Story* ("made in Port Melbourne, Australia since 1923"): <https://vegemite.com.au/heritage/the-vegemite-story/> | Australian Dictionary of Biography (ANU), *Cyril Percy Callister*: <https://adb.anu.edu.au/biography/callister-cyril-percy-5468> & Wikipedia *Vegemite* |
| `q4-chrono-2` | **The Hills Hoist — 1945** (Lance Hill began manufacturing rotary Hills Hoists in Adelaide in 1945) | Wikipedia, *Hills Hoist* (citing National Archives of Australia & Adelaide historical records): <https://en.wikipedia.org/wiki/Hills_Hoist> | National Library of Australia / Trove historical manufacturing records (Glenunga 1945 backyard production; Hills Hoists partnership 1946) |
| `q4-chrono-2` | **The Tim Tam — 1964** | Arnott's, *Tim Tam* ("Created in 1964, Arnott's Tim Tam..."): <https://www.arnotts.com/brands/tim-tam> | Wikipedia, *Tim Tam*: <https://en.wikipedia.org/wiki/Tim_Tam> |
| `q4-chrono-2` | **Graeme Clark’s team implants Rod Saunders — 1978** (Royal Victorian Eye and Ear Hospital) | Bionics Institute, *What is a Cochlear Implant?*: <https://www.bionicsinstitute.org/our-disease-focus/what-is-a-cochlear-implant/> | Australian Academy of Science, *Professor Graeme Clark*: <https://science.org.au/about-us/academy-fellows/discover-our-fellows/graeme-clark> |
| `q4-chrono-2` | **Google Maps — 2005** (launched 8 February 2005, built from Sydney's Where 2 Technologies) | Official Google Blog, *"Mapping your way"* (8 February 2005): <https://googleblog.blogspot.com/2005/02/mapping-your-way.html> | Wikipedia, *Google Maps*: <https://en.wikipedia.org/wiki/Google_Maps> |

### Round 5 — Pin Drop

| ID | Fact & coordinates verified | Source 1 | Source 2 |
|---|---|---|---|
| `q5-map` | **Uluru** (`-25.3444, 131.0369`, NT — within 0.15 km of monolith centre; top band 150 km) | Parks Australia, *Uluṟu-Kata Tjuṯa National Park*: <https://uluru.gov.au/discover/highlights/uluru/> & OpenStreetMap Nominatim (`-25.3456, 131.0370`) | Wikidata `Q33910` (`-25.3450, 131.0361`): <https://www.wikidata.org/wiki/Q33910> |
| `q5-map-2` | **Fremantle** — home port of the AFL's Dockers (`-32.0569, 115.7439`, WA — within 1.4 km of Fremantle CBD/port; top band 150 km) | Fremantle Football Club / AFL (`fremantlefc.com.au`) & Wikipedia *Fremantle Football Club* ("founded in 1994 to represent the port city of Fremantle"): <https://en.wikipedia.org/wiki/Fremantle_Football_Club> | Wikidata `Q606212` (`-32.0542, 115.7475`): <https://www.wikidata.org/wiki/Q606212> & OpenStreetMap Nominatim (`-32.0534, 115.7586`) |
| `q5-map-3` | **Atlanta** — hosted the 1996 Summer Olympics immediately before Sydney 2000 (`33.7490, -84.3880`, Downtown Atlanta — within 0.6 km of Five Points; top band 750 km) | Australian Olympic Committee, *Atlanta 1996* (<https://www.olympics.com.au/games/atlanta-1996/>) & *Sydney 2000* (<https://www.olympics.com.au/games/sydney-2000/>) | Wikidata `Q23556` (`33.7544, -84.3897`): <https://www.wikidata.org/wiki/Q23556> & OpenStreetMap Nominatim (`33.7545, -84.3898`) |
