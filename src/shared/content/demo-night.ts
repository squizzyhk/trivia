/**
 * Full fact-checked demo night (5 rounds, 11 questions, maximum score 47).
 *
 * Structure matches docs/prototype-plan.md §5.2–5.3:
 *   Round 1: Quick Squiz (3 classic, 2 pts each = 6)
 *   Round 2: Slow Reveal (2 progressive clues, 5-3-2-1 = 10)
 *   Round 3: The Wall (1 connecting wall, 4x1 + 2 bonus = 6)
 *   Round 4: Timeline (2 chronologies, max 5 each = 10)
 *   Round 5: Pin Drop (3 map pinpoints, max 5 each = 15)
 *
 * Every fact is verified against two reliable sources in docs/content-guide.md.
 */

import { BRAND } from '../brand';
import type { Night } from '../types';

export const DEMO_NIGHT: Night = {
  id: 'demo-night-v1',
  title: `${BRAND.name} Demo Night`,
  venue: BRAND.defaultVenue,
  showPromptOnPhones: false,
  rounds: [
    // -------------------------------------------------------------------------
    // Round 1: Quick Squiz (3 classic questions, 2 pts each, 30 s) — max 6
    // -------------------------------------------------------------------------
    {
      id: 'r1-classic',
      name: 'Quick Squiz',
      rule: 'Timed short answer — 2 points each, 30 seconds on the clock.',
      questions: [
        {
          id: 'q1-classic',
          kind: 'classic',
          category: 'Sport',
          prompt:
            'At full strength, add the players on the field for one men’s AFL team to the players on court for one netball team. What is the total?',
          answer: '25',
          accepted: ['25', 'twenty five', 'twenty-five'],
          points: 2,
          timeSeconds: 30,
          hostNote:
            '18 AFL players on the field (men’s premiership / Laws of Australian Football Law 5.1) + 7 netball players on court = 25.',
          explanation: '18 players on an AFL field plus 7 on a netball court makes 25.',
        },
        {
          id: 'q1-classic-2',
          kind: 'classic',
          category: 'Science & Invention',
          prompt:
            'David Warren helped develop the aircraft "black box". What bright colour are commercial flight recorders usually painted for visibility?',
          answer: 'Orange',
          accepted: [
            'orange',
            'bright orange',
            'international orange',
            'fluorescent orange',
            'blaze orange',
            'hi-vis orange',
            'high-visibility orange',
            'high visibility orange',
          ],
          points: 2,
          timeSeconds: 30,
          hostNote:
            'The question asks for the usual colour, not every permitted colour. US flight data recorder rules (14 CFR § 25.1459) permit bright orange or bright yellow.',
          explanation:
            'Commercial flight recorders are painted bright orange ("international orange") so investigators can spot them in wreckage.',
        },
        {
          id: 'q1-classic-3',
          kind: 'classic',
          category: 'History & Geography',
          prompt:
            'Which Australian state capital is named after the British Prime Minister who was in office when Queen Victoria came to the throne?',
          answer: 'Melbourne',
          accepted: ['Melbourne'],
          points: 2,
          timeSeconds: 30,
          hostNote:
            'William Lamb, 2nd Viscount Melbourne (Lord Melbourne), was PM 1835–1841; Queen Victoria acceded on 20 June 1837. Governor Sir Richard Bourke named the settlement Melbourne in March 1837.',
          explanation:
            'Named in 1837 after William Lamb, 2nd Viscount Melbourne, Britain’s Prime Minister when Queen Victoria acceded that June.',
        },
      ],
    },

    // -------------------------------------------------------------------------
    // Round 2: Slow Reveal (2 progressive-clue questions, 5-3-2-1, 20 s) — max 10
    // -------------------------------------------------------------------------
    {
      id: 'r2-clues',
      name: 'Slow Reveal',
      rule: 'Four clues hardest-first — lock in once for 5, 3, 2, or 1 point.',
      questions: [
        {
          id: 'q2-clues',
          kind: 'clues',
          category: 'Who am I?',
          clues: [
            'My name comes from a word for "lightning" in the Zhuang and Thai languages.',
            'I was born near Timaru, New Zealand, in 1926 and sold for just 160 guineas.',
            'My heart is in Canberra, my hide is in Melbourne and my skeleton is in Wellington.',
            'I am the chestnut racehorse who won the 1930 Melbourne Cup and died in California in 1932.',
          ],
          values: [5, 3, 2, 1],
          stageSeconds: 20,
          answer: 'Phar Lap',
          accepted: ['Phar Lap', 'Pharlap'],
          hostNote:
            'Heart at National Museum of Australia (Canberra), mounted hide at Melbourne Museum, skeleton at Te Papa (Wellington).',
          explanation:
            'Phar Lap ("sky flash" / lightning in Zhuang and Thai), champion thoroughbred foaled near Timaru in 1926.',
        },
        {
          id: 'q2-clues-2',
          kind: 'clues',
          category: 'What am I?',
          clues: [
            'When British naturalist George Shaw first described a specimen of me in 1799, he suspected a hoax and checked it for stitches.',
            'I hunt with my eyes, ears and nostrils shut, finding prey by sensing electric fields.',
            'Males of my kind carry a venomous spur on each hind leg.',
            "I am the egg-laying, duck-billed mammal on Australia's 20-cent coin.",
          ],
          values: [5, 3, 2, 1],
          stageSeconds: 20,
          answer: 'Platypus',
          accepted: [
            'platypus',
            'duck-billed platypus',
            'duck billed platypus',
            'ornithorhynchus anatinus',
          ],
          hostNote:
            'Captain John Hunter sent the first pelt and sketch from NSW in 1798; George Shaw published the first formal description in June 1799. Stuart Devlin designed the 20c reverse in 1966.',
          explanation:
            'Ornithorhynchus anatinus — one of the world’s few venomous, electroreceptive, egg-laying mammals.',
        },
      ],
    },

    // -------------------------------------------------------------------------
    // Round 3: The Wall (1 connecting wall, 180 s, 4 lives) — max 6
    // -------------------------------------------------------------------------
    {
      id: 'r3-wall',
      name: 'The Wall',
      rule: 'Sort 16 tiles into 4 connected groups of 4. 4 lives — 1 point per group, +2 to clear.',
      questions: [
        {
          id: 'q3-wall',
          kind: 'wall',
          prompt: 'Sort the 16 tiles into four connected groups of four.',
          groups: [
            {
              connection: 'Australian Prime Ministers',
              tiles: ['HOLT', 'FISHER', 'HUGHES', 'BARTON'],
            },
            {
              connection: 'Australian universities',
              tiles: ['DEAKIN', 'CURTIN', 'MONASH', 'BOND'],
            },
            {
              connection: 'Explorers who charted Australia',
              tiles: ['COOK', 'FLINDERS', 'STURT', 'BASS'],
            },
            {
              connection: 'Parts of a book',
              tiles: ['PAGE', 'SPINE', 'JACKET', 'INDEX'],
            },
          ],
          timeSeconds: 180,
          lives: 4,
          pointsPerGroup: 1,
          clearBonus: 2,
          hostNote:
            'Unique partition: only 4 book parts (fixes PAGE), only 4 explorers (fixes COOK, FLINDERS, STURT), leaving only 4 universities (fixes DEAKIN, CURTIN), leaving the 4 PMs. Red herrings: Deakin/Curtin/Cook/Page were also PMs; Flinders/Sturt/Cook also name universities; Bass/Fisher suggest fishing.',
        },
      ],
    },

    // -------------------------------------------------------------------------
    // Round 4: Timeline (2 chronologies, 60 s each, max 5) — max 10
    // -------------------------------------------------------------------------
    {
      id: 'r4-chrono',
      name: 'Timeline',
      rule: 'Put 5 items in order, earliest first — all in order 5, one out 3, two out 1.',
      questions: [
        {
          id: 'q4-chrono',
          kind: 'chrono',
          prompt: 'Order these Australian moments, earliest first.',
          items: [
            {
              id: 'federation',
              label: 'Federation of Australia',
              sortValue: 1901,
              displayDate: '1901',
            },
            {
              id: 'harbour-bridge',
              label: 'Sydney Harbour Bridge opens',
              sortValue: 1932,
              displayDate: '1932',
            },
            {
              id: 'melb-olympics',
              label: 'Melbourne hosts the Olympics',
              sortValue: 1956,
              displayDate: '1956',
            },
            {
              id: 'decimal-currency',
              label: 'Decimal currency arrives',
              sortValue: 1966,
              displayDate: '1966',
            },
            {
              id: 'opera-house',
              label: 'Sydney Opera House opens',
              sortValue: 1973,
              displayDate: '1973',
            },
          ],
          timeSeconds: 60,
          scoring: { exact: 5, oneOut: 3, twoOut: 1 },
          hostNote:
            '1 Jan 1901 → 19 Mar 1932 → 22 Nov 1956 → 14 Feb 1966 → 20 Oct 1973.',
        },
        {
          id: 'q4-chrono-2',
          kind: 'chrono',
          prompt: 'Order these by the year they first appeared, earliest first.',
          items: [
            {
              id: 'vegemite',
              label: 'Vegemite',
              sortValue: 1923,
              displayDate: '1923',
            },
            {
              id: 'hills-hoist',
              label: 'The Hills Hoist',
              sortValue: 1945,
              displayDate: '1945',
            },
            {
              id: 'tim-tam',
              label: 'The Tim Tam',
              sortValue: 1964,
              displayDate: '1964',
            },
            {
              id: 'cochlear-implant',
              label: 'Graeme Clark’s team implants Rod Saunders',
              sortValue: 1978,
              displayDate: '1978',
            },
            {
              id: 'google-maps',
              label: 'Google Maps',
              sortValue: 2005,
              displayDate: '2005',
            },
          ],
          timeSeconds: 60,
          scoring: { exact: 5, oneOut: 3, twoOut: 1 },
          hostNote:
            'Vegemite (1923) → Hills Hoist (1945) → Tim Tam (1964) → Graeme Clark’s team implants Rod Saunders (1978) → Google Maps (2005).',
        },
      ],
    },

    // -------------------------------------------------------------------------
    // Round 5: Pin Drop (3 map pinpoints, 45 s each, max 5) — max 15
    // -------------------------------------------------------------------------
    {
      id: 'r5-map',
      name: 'Pin Drop',
      rule: 'Drop a pin on the unlabelled map — closer pins score up to 5 points.',
      questions: [
        {
          id: 'q5-map',
          kind: 'map',
          prompt: 'Drop your pin on Uluru.',
          target: { lat: -25.3444, lng: 131.0369 },
          targetLabel: 'Uluru',
          view: 'australia',
          bands: [
            { maxKm: 150, points: 5 },
            { maxKm: 400, points: 3 },
            { maxKm: 800, points: 2 },
            { maxKm: 1500, points: 1 },
          ],
          timeSeconds: 45,
          hostNote: 'Uluṟu-Kata Tjuṯa National Park, Northern Territory — ~335 km south-west of Alice Springs.',
        },
        {
          id: 'q5-map-2',
          kind: 'map',
          prompt: "Drop your pin on the home port of the AFL's Dockers.",
          target: { lat: -32.0569, lng: 115.7439 },
          targetLabel: 'Fremantle',
          view: 'australia',
          bands: [
            { maxKm: 150, points: 5 },
            { maxKm: 400, points: 3 },
            { maxKm: 800, points: 2 },
            { maxKm: 1500, points: 1 },
          ],
          timeSeconds: 45,
          hostNote: 'Fremantle, Western Australia — port city at the mouth of the Swan River, south-west of Perth.',
        },
        {
          id: 'q5-map-3',
          kind: 'map',
          prompt: 'Drop your pin on the city that hosted the Summer Olympics immediately before Sydney.',
          target: { lat: 33.749, lng: -84.388 },
          targetLabel: 'Atlanta',
          view: 'world',
          bands: [
            { maxKm: 750, points: 5 },
            { maxKm: 1500, points: 3 },
            { maxKm: 3000, points: 2 },
            { maxKm: 5000, points: 1 },
          ],
          timeSeconds: 45,
          hostNote: 'Atlanta, Georgia, USA — hosted the 1996 Centennial Summer Olympics before Sydney 2000.',
        },
      ],
    },
  ],
};
