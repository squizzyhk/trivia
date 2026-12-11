import type { Question } from '../../../shared/types';

// Intentionally public: the offline playground must never import the live night.
export const PRACTICE_QUESTIONS: Question[] = [
  { kind: 'classic', id: 'practice-classic', prompt: 'What is the chemical symbol for silver?',
    answer: 'Ag', accepted: ['Ag'], points: 2, timeSeconds: 30 },
  { kind: 'clues', id: 'practice-clues', category: 'Which planet?',
    clues: ['Cassini studied me.', 'Titan orbits me.', 'I have prominent rings.', 'I am sixth from the Sun.'],
    answer: 'Saturn', accepted: ['Saturn'], values: [5, 3, 2, 1], stageSeconds: 20 },
  { kind: 'wall', id: 'practice-wall', prompt: 'Find the four connections.', groups: [
    { connection: 'Chess pieces', tiles: ['Rook', 'Pawn', 'Bishop', 'Knight'] },
    { connection: 'Card suits', tiles: ['Hearts', 'Spades', 'Clubs', 'Diamonds'] },
    { connection: 'Seasons', tiles: ['Spring', 'Summer', 'Autumn', 'Winter'] },
    { connection: 'Cardinal directions', tiles: ['North', 'South', 'East', 'West'] },
  ], timeSeconds: 180, lives: 4, pointsPerGroup: 1, clearBonus: 2 },
  { kind: 'chrono', id: 'practice-chrono', prompt: 'Order these flight milestones, earliest first.',
    items: ([['Wright Flyer flies', 1903], ['Sputnik 1 launches', 1957], ['Apollo 11 lands on the Moon', 1969],
      ['First Space Shuttle launch', 1981], ['James Webb Space Telescope launches', 2021]] as const)
      .map(([label, year]) => ({ id: label, label, sortValue: year, displayDate: String(year) })),
    timeSeconds: 60, scoring: { exact: 5, oneOut: 3, twoOut: 1 } },
  { kind: 'map', id: 'practice-map', prompt: 'Place a pin on Tokyo.', targetLabel: 'Tokyo',
    target: { lat: 35.68, lng: 139.69 }, view: 'world', timeSeconds: 45,
    bands: [{ maxKm: 500, points: 5 }, { maxKm: 1500, points: 3 }] },
];
