/**
 * Scripted bot teams for live demos and automated end-to-end verification.
 *
 * Usage:
 *   npm run bots
 *   npm run bots -- --teams 4
 *   npm run bots -- --teams 4 --url http://localhost:3001 --room SQUIZ
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io as createClient, type Socket } from 'socket.io-client';
import { BRAND } from '../src/shared/brand';
import { DEMO_NIGHT } from '../src/shared/content/demo-night';
import type { ChronoQuestion } from '../src/shared/formats/chrono/types';
import type { ClassicQuestion } from '../src/shared/formats/classic/types';
import type { CluesQuestion } from '../src/shared/formats/clues/types';
import type { LatLng, MapQuestion } from '../src/shared/formats/map/types';
import type { WallFeedback, WallPublic, WallQuestion } from '../src/shared/formats/wall/types';
import {
  type ClientToServerEvents,
  type HelloAck,
  type ServerToClientEvents,
  SOCKET_EVENTS,
  type TeamAnswerAck,
} from '../src/shared/protocol';
import type { Night, PublicQuestion, Question, TeamView } from '../src/shared/types';

export type TypedBotSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** The four canonical demo bot team names. */
export const DEFAULT_BOT_NAMES = [
  'Quizzy Rascals',
  'Les Quizerables',
  'Agatha Quiztie',
  'The Squizzards',
] as const;

const EXTRA_BOT_NAMES = [
  'Fact Checkers',
  'Trivial Pursuers',
  'Barstool Brains',
  'Quiztopher Nolan',
  'Smarty Pints',
  'Know It Ales',
  'Pub Scholars',
  'Table Ten Titans',
] as const;

export type BotActionPlan =
  | {
      kind: 'classic';
      text: string;
      lock: boolean;
      draftText?: string;
      delayFraction: number;
    }
  | {
      kind: 'clues';
      text: string;
      targetStage: number;
      lock: boolean;
      delayFraction: number;
      sendAwaySignal?: boolean;
    }
  | {
      kind: 'wall';
      /** Each entry is 4 tile labels mapped dynamically onto shuffled public tile ids. */
      guesses: string[][];
      startFraction: number;
    }
  | {
      kind: 'chrono';
      order: string[];
      lock: boolean;
      draftOrder?: string[];
      delayFraction: number;
    }
  | {
      kind: 'map';
      pin: LatLng;
      draftPin?: LatLng;
      lock: boolean;
      delayFraction: number;
    };

export type BotSkillTier = 'high' | 'mid-high' | 'mid' | 'low';

export interface BotProfile {
  readonly name: string;
  readonly skill: BotSkillTier;
  planForQuestion(pub: PublicQuestion, full?: Question): BotActionPlan;
}

// ---------------------------------------------------------------------------
// Deterministic DEMO_NIGHT playbooks for the four canonical bot teams
// ---------------------------------------------------------------------------

type DemoPlaybook = Record<string, BotActionPlan>;

const QUIZZY_RASCALS_PLAYBOOK: DemoPlaybook = {
  // Round 1: Quick Squiz (2 + 2 + 2 = 6)
  'q1-classic': {
    kind: 'classic',
    draftText: '2',
    text: '25',
    lock: true,
    delayFraction: 0.16,
  },
  'q1-classic-2': {
    kind: 'classic',
    text: 'International orange',
    lock: true,
    delayFraction: 0.18,
  },
  'q1-classic-3': {
    kind: 'classic',
    text: 'Melbourne',
    lock: true,
    delayFraction: 0.15,
  },
  // Round 2: Slow Reveal (5 + 3 = 8)
  'q2-clues': {
    kind: 'clues',
    targetStage: 0,
    text: 'Phar Lap',
    lock: true,
    delayFraction: 0.16,
  },
  'q2-clues-2': {
    kind: 'clues',
    targetStage: 1,
    text: 'Platypus',
    lock: true,
    delayFraction: 0.18,
  },
  // Round 3: The Wall — clean sweep (4/4 + 2 clear bonus = 6)
  'q3-wall': {
    kind: 'wall',
    startFraction: 0.04,
    guesses: [
      ['PAGE', 'SPINE', 'JACKET', 'INDEX'],
      ['COOK', 'FLINDERS', 'STURT', 'BASS'],
      ['DEAKIN', 'CURTIN', 'MONASH', 'BOND'],
    ],
  },
  // Round 4: Timeline (5 + 3 = 8)
  'q4-chrono': {
    kind: 'chrono',
    draftOrder: [
      'federation',
      'melb-olympics',
      'harbour-bridge',
      'decimal-currency',
      'opera-house',
    ],
    order: [
      'federation',
      'harbour-bridge',
      'melb-olympics',
      'decimal-currency',
      'opera-house',
    ],
    lock: true,
    delayFraction: 0.18,
  },
  'q4-chrono-2': {
    kind: 'chrono',
    // 1 item out of place (LIS = 4) -> 3 pts
    order: [
      'vegemite',
      'tim-tam',
      'hills-hoist',
      'cochlear-implant',
      'google-maps',
    ],
    lock: true,
    delayFraction: 0.2,
  },
  // Round 5: Pin Drop (5 + 5 + 3 = 13) -> Total 41
  'q5-map': {
    kind: 'map',
    draftPin: { lat: -24.8, lng: 132.0 },
    pin: { lat: -25.6, lng: 131.2 }, // ~33 km from Uluru -> 5 pts
    lock: true,
    delayFraction: 0.18,
  },
  'q5-map-2': {
    kind: 'map',
    draftPin: { lat: -31.5, lng: 116.2 },
    pin: { lat: -31.95, lng: 115.86 }, // ~16 km from Fremantle -> 5 pts
    lock: true,
    delayFraction: 0.18,
  },
  'q5-map-3': {
    kind: 'map',
    pin: { lat: 40.7128, lng: -74.006 }, // NYC, ~1,200 km from Atlanta -> 3 pts
    lock: true,
    delayFraction: 0.2,
  },
};

const LES_QUIZERABLES_PLAYBOOK: DemoPlaybook = {
  // Round 1: Quick Squiz (2 + 2 + 0 = 4)
  'q1-classic': {
    kind: 'classic',
    text: 'twenty-five',
    lock: true,
    delayFraction: 0.24,
  },
  'q1-classic-2': {
    kind: 'classic',
    // Edit distance 1 from "orange" -> fuzzy match (2 pts)
    text: 'Ornge',
    lock: true,
    delayFraction: 0.24,
  },
  'q1-classic-3': {
    kind: 'classic',
    text: 'Adelaide',
    lock: true,
    delayFraction: 0.22,
  },
  // Round 2: Slow Reveal (3 + 0 = 3)
  'q2-clues': {
    kind: 'clues',
    targetStage: 1,
    text: 'Phar Lap',
    lock: true,
    delayFraction: 0.2,
  },
  'q2-clues-2': {
    kind: 'clues',
    targetStage: 0,
    text: 'Echidna',
    lock: true,
    delayFraction: 0.28,
  },
  // Round 3: The Wall — hits PM red herring once, then clears (4/4 + 2 = 6)
  'q3-wall': {
    kind: 'wall',
    startFraction: 0.05,
    guesses: [
      ['DEAKIN', 'CURTIN', 'COOK', 'PAGE'],
      ['PAGE', 'SPINE', 'JACKET', 'INDEX'],
      ['COOK', 'FLINDERS', 'STURT', 'BASS'],
      ['HOLT', 'FISHER', 'HUGHES', 'BARTON'],
    ],
  },
  // Round 4: Timeline (1 + 5 = 6)
  'q4-chrono': {
    kind: 'chrono',
    // 2 items out of place (LIS = 3: 1901, 1966, 1973) -> 1 pt
    order: [
      'melb-olympics',
      'harbour-bridge',
      'federation',
      'decimal-currency',
      'opera-house',
    ],
    lock: true,
    delayFraction: 0.24,
  },
  'q4-chrono-2': {
    kind: 'chrono',
    order: [
      'vegemite',
      'hills-hoist',
      'tim-tam',
      'cochlear-implant',
      'google-maps',
    ],
    lock: true,
    delayFraction: 0.25,
  },
  // Round 5: Pin Drop (3 + 1 + 1 = 5) -> Total 24
  'q5-map': {
    kind: 'map',
    pin: { lat: -23.7, lng: 133.88 }, // Alice Springs, ~340 km from Uluru -> 3 pts
    lock: true,
    delayFraction: 0.25,
  },
  'q5-map-2': {
    kind: 'map',
    pin: { lat: -25.0, lng: 125.0 }, // ~1,197 km from Fremantle -> 1 pt
    lock: true,
    delayFraction: 0.26,
  },
  'q5-map-3': {
    kind: 'map',
    pin: { lat: 34.0522, lng: -118.2437 }, // LA, ~3,110 km from Atlanta -> 1 pt
    lock: true,
    delayFraction: 0.26,
  },
};

const AGATHA_QUIZTIE_PLAYBOOK: DemoPlaybook = {
  // Round 1: Quick Squiz (0 + 2 + 2 = 4)
  'q1-classic': {
    kind: 'classic',
    // Numeric answers must match exactly (26 != 25) -> 0 pts
    text: '26',
    lock: true,
    delayFraction: 0.3,
  },
  'q1-classic-2': {
    kind: 'classic',
    text: 'Orange',
    lock: true,
    delayFraction: 0.3,
  },
  'q1-classic-3': {
    kind: 'classic',
    // Edit distance 1 from "melbourne" -> fuzzy match (2 pts)
    text: 'Melborne',
    lock: true,
    delayFraction: 0.28,
  },
  // Round 2: Slow Reveal (2 + 5 = 7)
  'q2-clues': {
    kind: 'clues',
    targetStage: 2,
    text: 'Pharlap',
    lock: true,
    delayFraction: 0.22,
  },
  'q2-clues-2': {
    kind: 'clues',
    targetStage: 0,
    text: 'Duck-billed platypus',
    lock: true,
    delayFraction: 0.16,
  },
  // Round 3: The Wall — solves 2 groups, then loses all 4 lives -> 2 pts (frozen)
  'q3-wall': {
    kind: 'wall',
    startFraction: 0.05,
    guesses: [
      ['PAGE', 'SPINE', 'JACKET', 'INDEX'],
      ['DEAKIN', 'CURTIN', 'MONASH', 'BOND'],
      ['HOLT', 'FISHER', 'COOK', 'BASS'],
      ['HOLT', 'HUGHES', 'FLINDERS', 'STURT'],
      ['BARTON', 'FISHER', 'FLINDERS', 'BASS'],
      ['HUGHES', 'BARTON', 'COOK', 'STURT'],
    ],
  },
  // Round 4: Timeline (3 + 5 = 8)
  'q4-chrono': {
    kind: 'chrono',
    // 1 item out of place (LIS = 4) -> 3 pts
    order: [
      'federation',
      'melb-olympics',
      'harbour-bridge',
      'decimal-currency',
      'opera-house',
    ],
    lock: true,
    delayFraction: 0.3,
  },
  'q4-chrono-2': {
    kind: 'chrono',
    order: [
      'vegemite',
      'hills-hoist',
      'tim-tam',
      'cochlear-implant',
      'google-maps',
    ],
    lock: true,
    delayFraction: 0.3,
  },
  // Round 5: Pin Drop (2 + 5 + 5 = 12) -> Total 33
  'q5-map': {
    kind: 'map',
    pin: { lat: -30.5, lng: 133.5 }, // ~622 km from Uluru -> 2 pts
    lock: true,
    delayFraction: 0.32,
  },
  'q5-map-2': {
    kind: 'map',
    pin: { lat: -32.15, lng: 115.85 }, // ~14 km from Fremantle -> 5 pts
    lock: true,
    delayFraction: 0.32,
  },
  'q5-map-3': {
    kind: 'map',
    draftPin: { lat: 35.5, lng: -83.0 },
    pin: { lat: 34.5, lng: -84.0 }, // ~91 km from Atlanta -> 5 pts
    lock: true,
    delayFraction: 0.32,
  },
};

const THE_SQUIZZARDS_PLAYBOOK: DemoPlaybook = {
  // Round 1: Quick Squiz (2 + 0 + 0 = 2)
  'q1-classic': {
    kind: 'classic',
    // Unlocked draft intentionally left on screen to test auto-finalise at clock expiry
    text: 'twenty five',
    lock: false,
    delayFraction: 0.25,
  },
  'q1-classic-2': {
    kind: 'classic',
    text: 'Black',
    lock: true,
    delayFraction: 0.36,
  },
  'q1-classic-3': {
    kind: 'classic',
    text: 'Sydney',
    lock: true,
    delayFraction: 0.35,
  },
  // Round 2: Slow Reveal (0 + 1 = 1)
  'q2-clues': {
    kind: 'clues',
    targetStage: 0,
    text: 'Makybe Diva',
    lock: true,
    delayFraction: 0.28,
  },
  'q2-clues-2': {
    kind: 'clues',
    // Sends away signal on stage 0, drafts right answer on stage 2, finalised at stage 4 (1 pt)
    targetStage: 2,
    text: 'Platypus',
    lock: false,
    delayFraction: 0.22,
    sendAwaySignal: true,
  },
  // Round 3: The Wall — 4 wrong guesses, freezes with 0 groups -> 0 pts
  'q3-wall': {
    kind: 'wall',
    startFraction: 0.06,
    guesses: [
      ['BASS', 'FISHER', 'COOK', 'PAGE'],
      ['HOLT', 'DEAKIN', 'FLINDERS', 'SPINE'],
      ['HUGHES', 'CURTIN', 'STURT', 'JACKET'],
      ['BARTON', 'MONASH', 'BOND', 'INDEX'],
    ],
  },
  // Round 4: Timeline (0 + 1 = 1)
  'q4-chrono': {
    kind: 'chrono',
    // Reversed (4 items out of place) -> 0 pts
    order: [
      'opera-house',
      'decimal-currency',
      'melb-olympics',
      'harbour-bridge',
      'federation',
    ],
    lock: true,
    delayFraction: 0.36,
  },
  'q4-chrono-2': {
    kind: 'chrono',
    draftOrder: [
      'google-maps',
      'tim-tam',
      'hills-hoist',
      'vegemite',
      'cochlear-implant',
    ],
    // 2 items out of place (LIS = 3: 1923, 1978, 2005) -> 1 pt
    order: [
      'tim-tam',
      'hills-hoist',
      'vegemite',
      'cochlear-implant',
      'google-maps',
    ],
    lock: true,
    delayFraction: 0.36,
  },
  // Round 5: Pin Drop (0 + 3 + 0 = 3) -> Total 7
  'q5-map': {
    kind: 'map',
    pin: { lat: -33.8688, lng: 151.2093 }, // Sydney, >2,100 km from Uluru -> 0 pts
    lock: true,
    delayFraction: 0.38,
  },
  'q5-map-2': {
    kind: 'map',
    pin: { lat: -33.8, lng: 117.5 }, // ~254 km from Fremantle -> 3 pts
    lock: true,
    delayFraction: 0.38,
  },
  'q5-map-3': {
    kind: 'map',
    pin: { lat: -33.8688, lng: 151.2093 }, // Sydney, ~14,900 km from Atlanta -> 0 pts
    lock: true,
    delayFraction: 0.38,
  },
};

function buildFallbackPlan(
  skill: BotSkillTier,
  pub: PublicQuestion,
  full?: Question,
): BotActionPlan {
  const delayBySkill: Record<BotSkillTier, number> = {
    high: 0.18,
    'mid-high': 0.24,
    mid: 0.3,
    low: 0.36,
  };
  const delayFraction = delayBySkill[skill];

  switch (pub.kind) {
    case 'classic': {
      const q = full?.kind === 'classic' ? (full as ClassicQuestion) : undefined;
      const right = q && (skill === 'high' || skill === 'mid-high');
      return {
        kind: 'classic',
        text: right ? q.answer : 'Not sure',
        lock: true,
        delayFraction,
      };
    }
    case 'clues': {
      const q = full?.kind === 'clues' ? (full as CluesQuestion) : undefined;
      const stageMap: Record<BotSkillTier, number> = {
        high: 0,
        'mid-high': 1,
        mid: 2,
        low: 3,
      };
      const targetStage = Math.min(stageMap[skill], Math.max(0, pub.totalClues - 1));
      return {
        kind: 'clues',
        text: q && skill !== 'low' ? q.answer : 'Wild guess',
        targetStage,
        lock: true,
        delayFraction: 0.2,
      };
    }
    case 'wall': {
      const q = full?.kind === 'wall' ? (full as WallQuestion) : undefined;
      if (q && skill === 'high') {
        return {
          kind: 'wall',
          startFraction: 0.05,
          guesses: q.groups.slice(0, Math.max(1, q.groups.length - 1)).map((g) => [...g.tiles]),
        };
      }
      const chunks: string[][] = [];
      for (let i = 0; i + pub.groupSize <= pub.tiles.length && chunks.length < pub.maxLives; i += pub.groupSize) {
        chunks.push(pub.tiles.slice(i, i + pub.groupSize).map((t) => t.text));
      }
      return {
        kind: 'wall',
        startFraction: 0.06,
        guesses: chunks,
      };
    }
    case 'chrono': {
      const q = full?.kind === 'chrono' ? (full as ChronoQuestion) : undefined;
      if (q) {
        const sorted = [...q.items].sort((a, b) => a.sortValue - b.sortValue).map((i) => i.id);
        if (skill === 'high') {
          return { kind: 'chrono', order: sorted, lock: true, delayFraction };
        }
        if (skill === 'mid-high' && sorted.length >= 2) {
          const copy = [...sorted];
          [copy[0], copy[1]] = [copy[1], copy[0]];
          return { kind: 'chrono', order: copy, lock: true, delayFraction };
        }
        return { kind: 'chrono', order: [...sorted].reverse(), lock: true, delayFraction };
      }
      return {
        kind: 'chrono',
        order: pub.items.map((i) => i.id),
        lock: true,
        delayFraction,
      };
    }
    case 'map': {
      const q = full?.kind === 'map' ? (full as MapQuestion) : undefined;
      const offsetBySkill: Record<BotSkillTier, number> = {
        high: 0.2,
        'mid-high': 2.0,
        mid: 5.5,
        low: 18.0,
      };
      const offset = offsetBySkill[skill];
      const base: LatLng = q
        ? q.target
        : pub.view === 'australia'
          ? { lat: -25.5, lng: 134.0 }
          : { lat: 20.0, lng: 0.0 };
      return {
        kind: 'map',
        pin: {
          lat: Math.max(-85, Math.min(85, base.lat + offset)),
          lng: Math.max(-175, Math.min(175, base.lng + offset)),
        },
        lock: true,
        delayFraction,
      };
    }
  }
}

function createProfile(
  name: string,
  skill: BotSkillTier,
  playbook: DemoPlaybook,
): BotProfile {
  return {
    name,
    skill,
    planForQuestion(pub, full) {
      return playbook[pub.id] ?? buildFallbackPlan(skill, pub, full);
    },
  };
}

/** The four canonical demo bot profiles, matching docs/prototype-plan.md §4.5. */
export const BOT_PROFILES: readonly BotProfile[] = [
  createProfile(DEFAULT_BOT_NAMES[0], 'high', QUIZZY_RASCALS_PLAYBOOK),
  createProfile(DEFAULT_BOT_NAMES[1], 'mid', LES_QUIZERABLES_PLAYBOOK),
  createProfile(DEFAULT_BOT_NAMES[2], 'mid-high', AGATHA_QUIZTIE_PLAYBOOK),
  createProfile(DEFAULT_BOT_NAMES[3], 'low', THE_SQUIZZARDS_PLAYBOOK),
];

/** Build `count` bot profiles (1..30), starting with the four canonical demo bots. */
export function buildBotProfiles(count: number): BotProfile[] {
  const clamped = Math.max(1, Math.min(30, Math.floor(count)));
  const profiles: BotProfile[] = [];
  for (let i = 0; i < clamped; i++) {
    if (i < BOT_PROFILES.length) {
      profiles.push(BOT_PROFILES[i]);
      continue;
    }
    const base = BOT_PROFILES[i % BOT_PROFILES.length];
    const extraName = EXTRA_BOT_NAMES[i - BOT_PROFILES.length] ?? `Bot Table ${i + 1}`;
    profiles.push({
      name: extraName,
      skill: base.skill,
      planForQuestion(pub, full) {
        return base.planForQuestion(pub, full);
      },
    });
  }
  return profiles;
}

// ---------------------------------------------------------------------------
// Socket.IO bot client runtime
// ---------------------------------------------------------------------------

export interface BotTeamOptions {
  url: string;
  roomCode?: string;
  profile: BotProfile;
  night?: Night;
  log?: (message: string) => void;
  quiet?: boolean;
  reconnection?: boolean;
  connectTimeoutMs?: number;
  onView?: (botName: string, view: TeamView) => void;
}

export interface BotTeamHandle {
  readonly name: string;
  readonly teamId: string;
  readonly secret: string;
  readonly socket: TypedBotSocket;
  getLatestView(): TeamView | null;
  stop(): void;
}

export interface BotFleetOptions {
  url: string;
  roomCode?: string;
  teams?: number;
  profiles?: readonly BotProfile[];
  night?: Night;
  log?: (message: string) => void;
  quiet?: boolean;
  reconnection?: boolean;
  connectTimeoutMs?: number;
  onView?: (botName: string, view: TeamView) => void;
}

export interface BotFleetHandle {
  readonly bots: readonly BotTeamHandle[];
  stop(): void;
}

function indexNightQuestions(night: Night): Map<string, Question> {
  const map = new Map<string, Question>();
  for (const round of night.rounds) {
    for (const q of round.questions) {
      map.set(q.id, q);
    }
  }
  return map;
}

function computeDelayMs(effectiveWindowMs: number, fraction: number, minMs = 30): number {
  const safeMax = Math.max(minMs, Math.min(25_000, effectiveWindowMs - 250));
  const raw = Math.round(effectiveWindowMs * fraction);
  return Math.max(minMs, Math.min(raw, safeMax));
}

function resolveWallGuessTileIds(
  pub: WallPublic,
  tileLabels: readonly string[],
  alreadyFoundTileIds: ReadonlySet<string>,
): string[] | null {
  const idByText = new Map<string, string>();
  for (const tile of pub.tiles) {
    idByText.set(tile.text.trim().toUpperCase(), tile.id);
  }
  const tileIds: string[] = [];
  for (const label of tileLabels) {
    const id = idByText.get(label.trim().toUpperCase());
    if (!id || alreadyFoundTileIds.has(id) || tileIds.includes(id)) {
      return null;
    }
    tileIds.push(id);
  }
  return tileIds.length === pub.groupSize ? tileIds : null;
}

function isPermutationOf(candidate: readonly string[], validIds: readonly string[]): boolean {
  if (candidate.length !== validIds.length) return false;
  const set = new Set(validIds);
  const seen = new Set<string>();
  for (const id of candidate) {
    if (!set.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return seen.size === validIds.length;
}

function emitAnswer(
  socket: TypedBotSocket,
  questionId: string,
  payload: unknown,
  final: boolean,
): Promise<TeamAnswerAck> {
  if (!socket.connected) {
    return Promise.resolve({ ok: false, error: 'Socket disconnected' });
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, error: 'Answer ack timed out' });
    }, 4000);
    socket.emit(SOCKET_EVENTS.TEAM_ANSWER, { questionId, payload, final }, (ack) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ack);
    });
  });
}

function emitHello(
  socket: TypedBotSocket,
  payload:
    | { code: string; role: 'team'; name: string }
    | { code: string; role: 'team'; teamId: string; secret: string },
  timeoutMs: number,
): Promise<HelloAck> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Timed out waiting for hello ack'));
    }, timeoutMs);
    socket.emit(SOCKET_EVENTS.HELLO, payload, (ack) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ack);
    });
  });
}

/** Connect and run a single scripted bot team until `stop()` is called. */
export async function startBotTeam(options: BotTeamOptions): Promise<BotTeamHandle> {
  const roomCode = (options.roomCode ?? BRAND.defaultRoomCode).trim().toUpperCase();
  const night = options.night ?? DEMO_NIGHT;
  const questionById = indexNightQuestions(night);
  const connectTimeoutMs = options.connectTimeoutMs ?? 8000;
  const emitLog = options.quiet
    ? () => undefined
    : (options.log ?? ((msg: string) => console.log(msg)));
  const botName = options.profile.name;

  const socket: TypedBotSocket = createClient(options.url, {
    transports: ['websocket', 'polling'],
    reconnection: options.reconnection ?? true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 3000,
    forceNew: true,
    timeout: connectTimeoutMs,
  });

  let teamId = '';
  let secret = '';
  let latestView: TeamView | null = null;
  let stopped = false;

  let activeStageKey: string | null = null;
  let stageToken = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const completedQuestions = new Set<string>();
  const awaySentQuestions = new Set<string>();
  const loggedReveals = new Set<string>();
  let loggedFinal = false;

  const clearStageWork = () => {
    stageToken += 1;
    for (const timer of timers) {
      clearTimeout(timer);
    }
    timers.clear();
  };

  const sleepForStage = (ms: number, token: number): Promise<boolean> =>
    new Promise((resolve) => {
      if (stopped || token !== stageToken) {
        resolve(false);
        return;
      }
      const timer = setTimeout(() => {
        timers.delete(timer);
        resolve(!stopped && token === stageToken);
      }, Math.max(0, ms));
      timers.add(timer);
    });

  const runClassicPlan = async (
    qId: string,
    plan: Extract<BotActionPlan, { kind: 'classic' }>,
    effectiveWindowMs: number,
    token: number,
  ) => {
    if (plan.lock && plan.draftText !== undefined) {
      const draftMs = computeDelayMs(effectiveWindowMs, plan.delayFraction * 0.45, 30);
      const lockMs = Math.max(
        draftMs + 40,
        computeDelayMs(effectiveWindowMs, plan.delayFraction, 70),
      );
      if (!(await sleepForStage(draftMs, token))) return;
      await emitAnswer(socket, qId, { text: plan.draftText }, false);

      if (!(await sleepForStage(lockMs - draftMs, token))) return;
      const ack = await emitAnswer(socket, qId, { text: plan.text }, true);
      if (ack.ok) {
        completedQuestions.add(qId);
        emitLog(`[${botName}] Locked Quick Squiz (${qId}): "${plan.text}"`);
      }
      return;
    }

    const delayMs = computeDelayMs(effectiveWindowMs, plan.delayFraction, 40);
    if (!(await sleepForStage(delayMs, token))) return;
    const ack = await emitAnswer(socket, qId, { text: plan.text }, plan.lock);
    if (ack.ok) {
      completedQuestions.add(qId);
      emitLog(
        `[${botName}] ${plan.lock ? 'Locked' : 'Drafted'} Quick Squiz (${qId}): "${plan.text}"`,
      );
    }
  };

  const runCluesPlan = async (
    qId: string,
    stageIndex: number,
    plan: Extract<BotActionPlan, { kind: 'clues' }>,
    effectiveWindowMs: number,
    token: number,
  ) => {
    if (plan.sendAwaySignal && stageIndex === 0 && !awaySentQuestions.has(qId)) {
      awaySentQuestions.add(qId);
      const awayStartMs = computeDelayMs(effectiveWindowMs, 0.16, 30);
      const awayEndMs = Math.max(awayStartMs + 60, computeDelayMs(effectiveWindowMs, 0.38, 90));
      void (async () => {
        if (!(await sleepForStage(awayStartMs, token))) return;
        socket.emit(SOCKET_EVENTS.TEAM_FOCUS, { questionId: qId, visible: false });
        emitLog(`[${botName}] Briefly switched away during ${qId}`);
        if (!(await sleepForStage(awayEndMs - awayStartMs, token))) return;
        socket.emit(SOCKET_EVENTS.TEAM_FOCUS, { questionId: qId, visible: true });
      })();
    }

    if (stageIndex < plan.targetStage) {
      return;
    }

    const delayMs = computeDelayMs(effectiveWindowMs, plan.delayFraction, 40);
    if (!(await sleepForStage(delayMs, token))) return;
    const ack = await emitAnswer(socket, qId, { text: plan.text }, plan.lock);
    if (ack.ok) {
      completedQuestions.add(qId);
      emitLog(
        `[${botName}] ${plan.lock ? 'Locked' : 'Drafted'} Slow Reveal (${qId}, clue ${stageIndex + 1}): "${plan.text}"`,
      );
    }
  };

  const runWallPlan = async (
    pub: WallPublic,
    view: TeamView,
    plan: Extract<BotActionPlan, { kind: 'wall' }>,
    effectiveWindowMs: number,
    token: number,
  ) => {
    const foundTileIds = new Set<string>();
    let attempts = 0;
    if (view.myAnswer && 'foundGroups' in view.myAnswer) {
      attempts = view.myAnswer.wrongGuesses.length + view.myAnswer.foundGroups.filter(g => !g.autoCompleted).length;
      for (const fg of view.myAnswer.foundGroups) {
        for (const id of fg.tileIds) {
          foundTileIds.add(id);
        }
      }
    }

    const count = Math.max(1, plan.guesses.length);
    const rawStep = Math.floor((effectiveWindowMs * 0.4) / (count + 1));
    const stepMs = Math.min(10_000, Math.max(45, rawStep));
    const initialMs = Math.min(
      Math.max(40, Math.floor(effectiveWindowMs * plan.startFraction)),
      Math.max(40, effectiveWindowMs - stepMs * count - 250),
    );

    for (let i = attempts; i < plan.guesses.length; i++) {
      const waitMs = i === 0 ? initialMs : stepMs;
      if (!(await sleepForStage(waitMs, token))) return;

      const tileIds = resolveWallGuessTileIds(pub, plan.guesses[i], foundTileIds);
      if (!tileIds) continue;

      const ack = await emitAnswer(socket, pub.id, { tileIds }, true);
      if (!ack.ok) return;

      const feedback = ack.feedback as WallFeedback | undefined;
      if (feedback?.outcome === 'found') {
        for (const id of feedback.tileIds) foundTileIds.add(id);
        if (feedback.autoCompleted) {
          for (const id of feedback.autoCompleted.tileIds) foundTileIds.add(id);
        }
        emitLog(
          `[${botName}] The Wall (${pub.id}): found group${feedback.solved ? ' — wall cleared!' : ''}`,
        );
        if (feedback.solved) {
          completedQuestions.add(pub.id);
          return;
        }
      } else if (feedback?.outcome === 'wrong') {
        emitLog(
          `[${botName}] The Wall (${pub.id}): wrong guess (${feedback.livesLeft} lives left${feedback.frozen ? ', frozen' : ''})`,
        );
        if (feedback.frozen) {
          completedQuestions.add(pub.id);
          return;
        }
      }
    }

    completedQuestions.add(pub.id);
  };

  const runChronoPlan = async (
    qId: string,
    validIds: readonly string[],
    plan: Extract<BotActionPlan, { kind: 'chrono' }>,
    effectiveWindowMs: number,
    token: number,
  ) => {
    const order = isPermutationOf(plan.order, validIds) ? plan.order : [...validIds];
    const draftOrder =
      plan.draftOrder && isPermutationOf(plan.draftOrder, validIds)
        ? plan.draftOrder
        : undefined;

    if (plan.lock && draftOrder) {
      const draftMs = computeDelayMs(effectiveWindowMs, plan.delayFraction * 0.48, 30);
      const lockMs = Math.max(
        draftMs + 40,
        computeDelayMs(effectiveWindowMs, plan.delayFraction, 70),
      );
      if (!(await sleepForStage(draftMs, token))) return;
      await emitAnswer(socket, qId, { order: draftOrder }, false);

      if (!(await sleepForStage(lockMs - draftMs, token))) return;
      const ack = await emitAnswer(socket, qId, { order }, true);
      if (ack.ok) {
        completedQuestions.add(qId);
        emitLog(`[${botName}] Locked Timeline (${qId}): [${order.join(' -> ')}]`);
      }
      return;
    }

    const delayMs = computeDelayMs(effectiveWindowMs, plan.delayFraction, 40);
    if (!(await sleepForStage(delayMs, token))) return;
    const ack = await emitAnswer(socket, qId, { order }, plan.lock);
    if (ack.ok) {
      completedQuestions.add(qId);
      emitLog(`[${botName}] ${plan.lock ? 'Locked' : 'Drafted'} Timeline (${qId})`);
    }
  };

  const runMapPlan = async (
    qId: string,
    plan: Extract<BotActionPlan, { kind: 'map' }>,
    effectiveWindowMs: number,
    token: number,
  ) => {
    if (plan.lock && plan.draftPin) {
      const draftMs = computeDelayMs(effectiveWindowMs, plan.delayFraction * 0.48, 30);
      const lockMs = Math.max(
        draftMs + 40,
        computeDelayMs(effectiveWindowMs, plan.delayFraction, 70),
      );
      if (!(await sleepForStage(draftMs, token))) return;
      await emitAnswer(socket, qId, plan.draftPin, false);

      if (!(await sleepForStage(lockMs - draftMs, token))) return;
      const ack = await emitAnswer(socket, qId, plan.pin, true);
      if (ack.ok) {
        completedQuestions.add(qId);
        emitLog(
          `[${botName}] Locked Pin Drop (${qId}): (${plan.pin.lat.toFixed(2)}, ${plan.pin.lng.toFixed(2)})`,
        );
      }
      return;
    }

    const delayMs = computeDelayMs(effectiveWindowMs, plan.delayFraction, 40);
    if (!(await sleepForStage(delayMs, token))) return;
    const ack = await emitAnswer(socket, qId, plan.pin, plan.lock);
    if (ack.ok) {
      completedQuestions.add(qId);
      emitLog(
        `[${botName}] ${plan.lock ? 'Locked' : 'Drafted'} Pin Drop (${qId}): (${plan.pin.lat.toFixed(2)}, ${plan.pin.lng.toFixed(2)})`,
      );
    }
  };

  const handleView = (view: TeamView) => {
    if (stopped) return;
    latestView = view;
    options.onView?.(botName, view);

    if (view.phase === 'lobby') {
      clearStageWork();
      activeStageKey = null;
      if (completedQuestions.size > 0 || loggedFinal) {
        completedQuestions.clear();
        awaySentQuestions.clear();
        loggedReveals.clear();
        loggedFinal = false;
        emitLog(`[${botName}] Night reset — waiting in lobby`);
      }
      return;
    }

    if (view.phase === 'question_revealed') {
      clearStageWork();
      activeStageKey = null;
      if (view.questionMeta && view.myMarking && !loggedReveals.has(view.questionMeta.id)) {
        loggedReveals.add(view.questionMeta.id);
        const detail = view.myMarking.detail ? ` — ${view.myMarking.detail}` : '';
        emitLog(
          `[${botName}] ${view.questionMeta.id}: +${view.myMarking.points}/${view.myMarking.max} (${view.myMarking.verdict}${detail}) | total ${view.myScore.total}`,
        );
      }
      return;
    }

    if (view.phase === 'final') {
      clearStageWork();
      activeStageKey = null;
      if (!loggedFinal) {
        loggedFinal = true;
        emitLog(
          `[${botName}] Final standing: #${view.myScore.rank} with ${view.myScore.total} pts`,
        );
      }
      return;
    }

    if (view.phase !== 'question_open' || !view.question || !view.clock) {
      clearStageWork();
      activeStageKey = null;
      return;
    }

    if (view.clock.pausedRemainingMs !== undefined) {
      clearStageWork();
      activeStageKey = null;
      return;
    }

    const pub = view.question;
    const qId = pub.id;

    if (completedQuestions.has(qId)) {
      return;
    }
    if (view.myAnswer && 'locked' in view.myAnswer && view.myAnswer.locked) {
      completedQuestions.add(qId);
      clearStageWork();
      activeStageKey = null;
      return;
    }

    const stageKey =
      pub.kind === 'clues' ? `${qId}:s${view.clock.stageIndex}` : `${qId}:open`;
    if (activeStageKey === stageKey) {
      return;
    }

    clearStageWork();
    activeStageKey = stageKey;
    const token = stageToken;

    const rawRemaining = Math.max(0, view.clock.endsAt - view.serverNow);
    const effectiveWindowMs = rawRemaining > 0 ? rawRemaining : view.clock.durationMs;
    const fullQuestion = questionById.get(qId);
    const plan = options.profile.planForQuestion(pub, fullQuestion);

    switch (plan.kind) {
      case 'classic':
        void runClassicPlan(qId, plan, effectiveWindowMs, token);
        break;
      case 'clues':
        void runCluesPlan(qId, view.clock.stageIndex, plan, effectiveWindowMs, token);
        break;
      case 'wall':
        if (pub.kind === 'wall') {
          void runWallPlan(pub, view, plan, effectiveWindowMs, token);
        }
        break;
      case 'chrono':
        if (pub.kind === 'chrono') {
          void runChronoPlan(
            qId,
            pub.items.map((i) => i.id),
            plan,
            effectiveWindowMs,
            token,
          );
        }
        break;
      case 'map':
        void runMapPlan(qId, plan, effectiveWindowMs, token);
        break;
    }
  };

  socket.on(SOCKET_EVENTS.VIEW, (view) => {
    if (view.role === 'team') {
      handleView(view);
    }
  });

  // Wait for initial connection.
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
      socket.disconnect();
      reject(new Error(`Timed out connecting bot "${botName}" to ${options.url}`));
    }, connectTimeoutMs);

    const onConnect = () => {
      clearTimeout(timer);
      socket.off('connect_error', onError);
      resolve();
    };
    const onError = (err: Error) => {
      clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.disconnect();
      reject(new Error(`Failed to connect bot "${botName}" to ${options.url}: ${err.message}`));
    };
    socket.once('connect', onConnect);
    socket.once('connect_error', onError);
  });

  const joinAck = await emitHello(
    socket,
    { code: roomCode, role: 'team', name: botName },
    connectTimeoutMs,
  );
  if (!joinAck.ok || !joinAck.teamId || !joinAck.secret) {
    socket.disconnect();
    const errMsg = joinAck.ok ? 'Missing credentials in hello ack' : joinAck.error;
    throw new Error(`Bot "${botName}" could not join room ${roomCode}: ${errMsg}`);
  }

  teamId = joinAck.teamId;
  secret = joinAck.secret;
  emitLog(`[${botName}] Joined room ${roomCode} (${teamId})`);

  socket.on('disconnect', (reason) => {
    clearStageWork();
    activeStageKey = null;
    if (reason === 'io server disconnect' && !stopped && options.reconnection !== false) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!stopped) socket.connect();
      }, 500);
      timers.add(timer);
    }
  });
  socket.on(SOCKET_EVENTS.TEAM_REVOKED, () => {
    stopped = true;
    clearStageWork();
    socket.removeAllListeners();
    socket.disconnect();
    emitLog(`[${botName}] Removed from the room`);
  });

  // Automatic resume on future reconnects (e.g. server restart during live demo).
  socket.on('connect', () => {
    if (stopped || !teamId || !secret) return;
    void (async () => {
      try {
        const resumeAck = await emitHello(
          socket,
          { code: roomCode, role: 'team', teamId, secret },
          connectTimeoutMs,
        );
        if (resumeAck.ok) {
          emitLog(`[${botName}] Reconnected to room ${roomCode}`);
          return;
        }
        // If room was wiped with keepTeams:false, rejoin cleanly by name.
        const freshAck = await emitHello(
          socket,
          { code: roomCode, role: 'team', name: botName },
          connectTimeoutMs,
        );
        if (freshAck.ok && freshAck.teamId && freshAck.secret) {
          teamId = freshAck.teamId;
          secret = freshAck.secret;
          completedQuestions.clear();
          awaySentQuestions.clear();
          loggedReveals.clear();
          loggedFinal = false;
          emitLog(`[${botName}] Re-joined room ${roomCode} (${teamId})`);
        }
      } catch {
        // Socket.IO will retry on next reconnect cycle.
      }
    })();
  });

  return {
    get name() {
      return botName;
    },
    get teamId() {
      return teamId;
    },
    get secret() {
      return secret;
    },
    socket,
    getLatestView: () => latestView,
    stop() {
      if (stopped) return;
      stopped = true;
      clearStageWork();
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
}

/** Join and run a fleet of scripted bot teams in join order. */
export async function startBotFleet(options: BotFleetOptions): Promise<BotFleetHandle> {
  const profiles = options.profiles ?? buildBotProfiles(options.teams ?? 4);
  const bots: BotTeamHandle[] = [];

  try {
    for (const profile of profiles) {
      const bot = await startBotTeam({
        url: options.url,
        roomCode: options.roomCode,
        profile,
        night: options.night,
        log: options.log,
        quiet: options.quiet,
        reconnection: options.reconnection,
        connectTimeoutMs: options.connectTimeoutMs,
        onView: options.onView,
      });
      bots.push(bot);
    }
  } catch (err) {
    for (const bot of bots) {
      bot.stop();
    }
    throw err;
  }

  return {
    bots,
    stop() {
      for (const bot of bots) {
        bot.stop();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// CLI argument parsing & entrypoint (`npm run bots -- --teams 4`)
// ---------------------------------------------------------------------------

export interface BotCliOptions {
  teams: number;
  url?: string;
  roomCode: string;
  quiet: boolean;
  help: boolean;
}

export function parseBotCliArgs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): BotCliOptions {
  let teams = 4;
  let url = env.SQUIZ_SERVER_URL?.trim() || undefined;
  let roomCode = (env.SQUIZ_ROOM_CODE?.trim() || BRAND.defaultRoomCode).toUpperCase();
  let quiet = false;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--quiet' || arg === '-q') {
      quiet = true;
      continue;
    }
    if (arg === '--teams' || arg === '-t') {
      const next = argv[++i];
      const parsed = Number(next);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 30) {
        throw new Error(`Invalid --teams value "${next ?? ''}" (expected integer 1..30)`);
      }
      teams = parsed;
      continue;
    }
    if (arg.startsWith('--teams=')) {
      const raw = arg.slice('--teams='.length);
      const parsed = Number(raw);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 30) {
        throw new Error(`Invalid --teams value "${raw}" (expected integer 1..30)`);
      }
      teams = parsed;
      continue;
    }
    if (arg === '--url' || arg === '-u') {
      const next = argv[++i];
      if (!next) {
        throw new Error('Missing value for --url');
      }
      url = next.trim();
      continue;
    }
    if (arg.startsWith('--url=')) {
      url = arg.slice('--url='.length).trim();
      continue;
    }
    if (arg === '--room' || arg === '-r') {
      const next = argv[++i];
      if (!next) {
        throw new Error('Missing value for --room');
      }
      roomCode = next.trim().toUpperCase();
      continue;
    }
    if (arg.startsWith('--room=')) {
      roomCode = arg.slice('--room='.length).trim().toUpperCase();
      continue;
    }
    throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
  }

  return { teams, url, roomCode, quiet, help };
}

async function isServerHealthy(baseUrl: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 500);
  try {
    const res = await fetch(`${baseUrl}/api/health`, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveDefaultServerUrl(env: NodeJS.ProcessEnv): Promise<string> {
  if (env.PORT?.trim()) {
    return `http://localhost:${env.PORT.trim()}`;
  }
  const devUrl = 'http://localhost:3001';
  if (await isServerHealthy(devUrl)) {
    return devUrl;
  }
  const prodUrl = 'http://localhost:3000';
  if (await isServerHealthy(prodUrl)) {
    return prodUrl;
  }
  return devUrl;
}

function formatUsage(): string {
  return [
    `${BRAND.name} Bot Runner`,
    '',
    'Usage:',
    '  npm run bots -- [options]',
    '',
    'Options:',
    '  --teams, -t <n>     Number of bot teams to join (1..30, default: 4)',
    '  --url, -u <url>     Server URL (default: auto-detect localhost:3001 or :3000)',
    `  --room, -r <code>   Room code to join (default: ${BRAND.defaultRoomCode})`,
    '  --quiet, -q         Suppress per-question logs',
    '  --help, -h          Show this help text',
    '',
    `Default 4 teams: ${DEFAULT_BOT_NAMES.join(', ')}`,
  ].join('\n');
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const current = path.resolve(fileURLToPath(import.meta.url));
  const invoked = path.resolve(entry);
  if (process.platform === 'win32') {
    return current.toLowerCase() === invoked.toLowerCase();
  }
  return current === invoked;
}

async function runCli(): Promise<void> {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }

  const parsed = parseBotCliArgs(process.argv.slice(2), process.env);
  if (parsed.help) {
    console.log(formatUsage());
    return;
  }

  const targetUrl = parsed.url ?? (await resolveDefaultServerUrl(process.env));
  const profiles = buildBotProfiles(parsed.teams);

  if (!parsed.quiet) {
    console.log(
      `${BRAND.name} bots connecting ${profiles.length} team(s) to ${targetUrl} (room ${parsed.roomCode})...`,
    );
  }

  const fleet = await startBotFleet({
    url: targetUrl,
    roomCode: parsed.roomCode,
    profiles,
    quiet: parsed.quiet,
  });

  if (!parsed.quiet) {
    console.log(
      `Ready: ${fleet.bots.map((b) => b.name).join(', ')}. Press Ctrl+C to disconnect.`,
    );
  }

  const shutdown = () => {
    if (!parsed.quiet) {
      console.log(`\nDisconnecting ${fleet.bots.length} bot(s)...`);
    }
    fleet.stop();
    process.exit(0);
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (isMainModule()) {
  runCli().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Bot runner error: ${message}`);
    process.exit(1);
  });
}
