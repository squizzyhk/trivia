import { describe, expect, it } from 'vitest';
import { BRAND } from '../brand';
import type { ChronoQuestion } from '../formats/chrono/types';
import type { ClassicQuestion } from '../formats/classic/types';
import type { CluesQuestion } from '../formats/clues/types';
import type { MapQuestion } from '../formats/map/types';
import type { WallQuestion } from '../formats/wall/types';
import { getAnyFormatModule } from '../formats/index';
import type { Night } from '../types';
import { matchAnswer } from '../util/answer-match';
import { DEMO_NIGHT } from './demo-night';
import { validateNight } from './validate';

function cloneDemoNight(): Night {
  return structuredClone(DEMO_NIGHT);
}

describe('DEMO_NIGHT content integrity', () => {
  it('passes structural validation with zero issues', () => {
    const result = validateNight(DEMO_NIGHT);
    expect(result).toEqual({ ok: true, issues: [] });
  });

  it('matches the 5-round, 11-question, 47-point demo night structure', () => {
    expect(DEMO_NIGHT.title).toBe(`${BRAND.name} Demo Night`);
    expect(DEMO_NIGHT.venue).toBe(BRAND.defaultVenue);
    expect(DEMO_NIGHT.showPromptOnPhones).toBe(false);

    expect(DEMO_NIGHT.rounds.map((r) => [r.name, r.questions.length])).toEqual([
      ['Quick Squiz', 3],
      ['Slow Reveal', 2],
      ['The Wall', 1],
      ['Timeline', 2],
      ['Pin Drop', 3],
    ]);

    const allQuestions = DEMO_NIGHT.rounds.flatMap((r) => r.questions);
    expect(allQuestions).toHaveLength(11);

    const maxScore = allQuestions.reduce(
      (sum, q) => sum + getAnyFormatModule(q.kind).maxPoints(q),
      0,
    );
    expect(maxScore).toBe(47);
  });

  it('matches canonical and variant answers for all classic and clues questions', () => {
    const classic = DEMO_NIGHT.rounds[0].questions as ClassicQuestion[];
    expect(matchAnswer('25', classic[0].accepted)).toBe(true);
    expect(matchAnswer('twenty-five', classic[0].accepted)).toBe(true);
    expect(matchAnswer('26', classic[0].accepted)).toBe(false);

    expect(matchAnswer('Orange', classic[1].accepted)).toBe(true);
    expect(matchAnswer('international orange', classic[1].accepted)).toBe(true);
    expect(matchAnswer('black', classic[1].accepted)).toBe(false);

    expect(matchAnswer('Melbourne', classic[2].accepted)).toBe(true);
    expect(matchAnswer('Sydney', classic[2].accepted)).toBe(false);

    const clues = DEMO_NIGHT.rounds[1].questions as CluesQuestion[];
    expect(matchAnswer('Phar Lap', clues[0].accepted)).toBe(true);
    expect(matchAnswer('pharlap', clues[0].accepted)).toBe(true);
    expect(matchAnswer('Platypus', clues[1].accepted)).toBe(true);
    expect(matchAnswer('the duck-billed platypus', clues[1].accepted)).toBe(true);
  });

  it('contains only knowledge-based questions (no opinion or survey phrasing)', () => {
    const opinionPattern =
      /\b(what does the room think|most popular opinion|your favourite|your favorite|survey says|in your opinion|vote for)\b/i;

    for (const round of DEMO_NIGHT.rounds) {
      expect(round.rule).not.toMatch(opinionPattern);
      for (const q of round.questions) {
        if ('prompt' in q && q.prompt) {
          expect(q.prompt).not.toMatch(opinionPattern);
        }
        if (q.kind === 'clues') {
          for (const clue of q.clues) {
            expect(clue).not.toMatch(opinionPattern);
          }
        }
      }
    }
  });
});

describe('validateNight structural checks', () => {
  it('fails for missing or duplicate night, round, and question IDs', () => {
    const missingNightId = cloneDemoNight();
    missingNightId.id = '   ';
    expect(validateNight(missingNightId).ok).toBe(false);

    const missingQuestionId = cloneDemoNight();
    missingQuestionId.rounds[0].questions[0].id = '';
    const missingRes = validateNight(missingQuestionId);
    expect(missingRes.ok).toBe(false);
    expect(missingRes.issues.some((i) => i.path === 'rounds[0].questions[0].id')).toBe(true);

    const dupQuestionId = cloneDemoNight();
    dupQuestionId.rounds[1].questions[0].id = dupQuestionId.rounds[0].questions[0].id;
    const dupRes = validateNight(dupQuestionId);
    expect(dupRes.ok).toBe(false);
    expect(dupRes.issues.some((i) => i.message.includes('Duplicate question id'))).toBe(true);

    const dupRoundId = cloneDemoNight();
    dupRoundId.rounds[1].id = dupRoundId.rounds[0].id;
    const dupRoundRes = validateNight(dupRoundId);
    expect(dupRoundRes.ok).toBe(false);
    expect(dupRoundRes.issues.some((i) => i.message.includes('Duplicate round id'))).toBe(true);
  });

  it('fails for a wall without 4 groups or without 4 tiles per group', () => {
    const threeGroups = cloneDemoNight();
    const wall3 = threeGroups.rounds[2].questions[0] as WallQuestion;
    wall3.groups.pop();
    const res3 = validateNight(threeGroups);
    expect(res3.ok).toBe(false);
    expect(res3.issues.some((i) => i.message.includes('exactly 4 groups'))).toBe(true);

    const shortGroup = cloneDemoNight();
    const wallShort = shortGroup.rounds[2].questions[0] as WallQuestion;
    wallShort.groups[1].tiles.pop();
    const resShort = validateNight(shortGroup);
    expect(resShort.ok).toBe(false);
    expect(resShort.issues.some((i) => i.message.includes('exactly 4 tiles'))).toBe(true);
  });

  it('fails for duplicate tile text within a group or across groups (case/whitespace insensitive)', () => {
    const dupSameGroup = cloneDemoNight();
    const wall1 = dupSameGroup.rounds[2].questions[0] as WallQuestion;
    wall1.groups[0].tiles[3] = 'HOLT';
    const res1 = validateNight(dupSameGroup);
    expect(res1.ok).toBe(false);
    expect(res1.issues.some((i) => i.message.includes('Duplicate wall tile'))).toBe(true);

    const dupCrossGroup = cloneDemoNight();
    const wall2 = dupCrossGroup.rounds[2].questions[0] as WallQuestion;
    wall2.groups[3].tiles[0] = '  holt  ';
    const res2 = validateNight(dupCrossGroup);
    expect(res2.ok).toBe(false);
    expect(res2.issues.some((i) => i.message.includes('Duplicate wall tile'))).toBe(true);
  });

  it('fails for chronology with tied sort values or fewer than 4 items', () => {
    const tiedSort = cloneDemoNight();
    const chrono1 = tiedSort.rounds[3].questions[0] as ChronoQuestion;
    chrono1.items[2].sortValue = chrono1.items[1].sortValue;
    const resTied = validateNight(tiedSort);
    expect(resTied.ok).toBe(false);
    expect(resTied.issues.some((i) => i.message.includes('Tied chronology sortValue'))).toBe(true);

    const tooFew = cloneDemoNight();
    const chrono2 = tooFew.rounds[3].questions[0] as ChronoQuestion;
    chrono2.items = chrono2.items.slice(0, 3);
    const resFew = validateNight(tooFew);
    expect(resFew.ok).toBe(false);
    expect(resFew.issues.some((i) => i.message.includes('at least 4 items'))).toBe(true);

    const dupItemId = cloneDemoNight();
    const chrono3 = dupItemId.rounds[3].questions[0] as ChronoQuestion;
    chrono3.items[1].id = chrono3.items[0].id;
    const resDupItem = validateNight(dupItemId);
    expect(resDupItem.ok).toBe(false);
    expect(resDupItem.issues.some((i) => i.message.includes('Duplicate chronology item id'))).toBe(
      true,
    );
  });

  it('fails for progressive clues whose clue count differs from value count or non-descending values', () => {
    const mismatch = cloneDemoNight();
    const clues1 = mismatch.rounds[1].questions[0] as CluesQuestion;
    clues1.values = [5, 3, 2];
    const resMismatch = validateNight(mismatch);
    expect(resMismatch.ok).toBe(false);
    expect(resMismatch.issues.some((i) => i.message.includes('must equal values count'))).toBe(
      true,
    );

    const nonDescending = cloneDemoNight();
    const clues2 = nonDescending.rounds[1].questions[0] as CluesQuestion;
    clues2.values = [5, 3, 4, 1];
    const resOrder = validateNight(nonDescending);
    expect(resOrder.ok).toBe(false);
    expect(resOrder.issues.some((i) => i.message.includes('strictly descending'))).toBe(true);
  });

  it('fails for map target outside valid coordinates or invalid bounds', () => {
    const badLat = cloneDemoNight();
    const map1 = badLat.rounds[4].questions[0] as MapQuestion;
    map1.target = { lat: -95, lng: 131 };
    const resLat = validateNight(badLat);
    expect(resLat.ok).toBe(false);
    expect(resLat.issues.some((i) => i.path.endsWith('.target'))).toBe(true);

    const badLng = cloneDemoNight();
    const map2 = badLng.rounds[4].questions[0] as MapQuestion;
    map2.target = { lat: -25, lng: 185 };
    expect(validateNight(badLng).ok).toBe(false);

    const nanCoord = cloneDemoNight();
    const map3 = nanCoord.rounds[4].questions[0] as MapQuestion;
    map3.target = { lat: Number.NaN, lng: 131 };
    expect(validateNight(nanCoord).ok).toBe(false);

    const badBounds = cloneDemoNight();
    const map4 = badBounds.rounds[4].questions[0] as MapQuestion;
    map4.view = { bounds: { minLat: -10, maxLat: -20, minLng: 110, maxLng: 155 } };
    const resBounds = validateNight(badBounds);
    expect(resBounds.ok).toBe(false);
    expect(resBounds.issues.some((i) => i.path.endsWith('.view.bounds'))).toBe(true);
  });

  it('fails for map bands not ascending in distance or not descending in points', () => {
    const badDist = cloneDemoNight();
    const map1 = badDist.rounds[4].questions[0] as MapQuestion;
    map1.bands = [
      { maxKm: 400, points: 5 },
      { maxKm: 400, points: 3 },
      { maxKm: 800, points: 2 },
    ];
    const resDist = validateNight(badDist);
    expect(resDist.ok).toBe(false);
    expect(resDist.issues.some((i) => i.message.includes('strictly ascending'))).toBe(true);

    const badPts = cloneDemoNight();
    const map2 = badPts.rounds[4].questions[0] as MapQuestion;
    map2.bands = [
      { maxKm: 150, points: 5 },
      { maxKm: 400, points: 5 },
      { maxKm: 800, points: 2 },
    ];
    const resPts = validateNight(badPts);
    expect(resPts.ok).toBe(false);
    expect(resPts.issues.some((i) => i.message.includes('strictly descending'))).toBe(true);

    const emptyBands = cloneDemoNight();
    const map3 = emptyBands.rounds[4].questions[0] as MapQuestion;
    map3.bands = [];
    expect(validateNight(emptyBands).ok).toBe(false);
  });

  it('accepts a valid custom bounds map view', () => {
    const customBounds = cloneDemoNight();
    const map = customBounds.rounds[4].questions[0] as MapQuestion;
    map.view = { bounds: { minLat: -44, maxLat: -10, minLng: 112, maxLng: 154 } };
    expect(validateNight(customBounds)).toEqual({ ok: true, issues: [] });
  });
});
