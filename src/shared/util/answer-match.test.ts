import { describe, expect, it } from 'vitest';
import {
  editDistance,
  isPurelyNumeric,
  matchAnswer,
  matchAnswerDetail,
  maxEditDistance,
  normalizeAnswer,
} from './answer-match';

describe('normalizeAnswer', () => {
  it('lowercases and trims whitespace', () => {
    expect(normalizeAnswer('  MeLbOuRnE  ')).toBe('melbourne');
    expect(normalizeAnswer('Phar   \t  Lap')).toBe('phar lap');
  });

  it('strips accents and diacritics', () => {
    expect(normalizeAnswer('Café')).toBe('cafe');
    expect(normalizeAnswer('Crème brûlée')).toBe('creme brulee');
    expect(normalizeAnswer('naïve')).toBe('naive');
    expect(normalizeAnswer('São Paulo')).toBe('sao paulo');
    expect(normalizeAnswer('ÜBER')).toBe('uber');
  });

  it('strips punctuation and normalizes hyphens/slashes to spaces', () => {
    expect(normalizeAnswer('"Orange!"')).toBe('orange');
    expect(normalizeAnswer('Melbourne.')).toBe('melbourne');
    expect(normalizeAnswer("O'Reilly")).toBe('oreilly');
    expect(normalizeAnswer('U.S.A.')).toBe('usa');
    expect(normalizeAnswer('twenty-five')).toBe('twenty five');
    expect(normalizeAnswer('duck-billed platypus')).toBe('duck billed platypus');
    expect(normalizeAnswer('1,500')).toBe('1500');
  });

  it('drops a leading article (the, a, an) only when followed by more text', () => {
    expect(normalizeAnswer('The Beatles')).toBe('beatles');
    expect(normalizeAnswer('a platypus')).toBe('platypus');
    expect(normalizeAnswer('An Inspector Calls')).toBe('inspector calls');
    expect(normalizeAnswer('  "The"   Sydney Harbour Bridge! ')).toBe(
      'sydney harbour bridge',
    );
    // Does not strip prefixes inside words
    expect(normalizeAnswer('Theater')).toBe('theater');
    expect(normalizeAnswer('Antarctic')).toBe('antarctic');
    expect(normalizeAnswer('Apple')).toBe('apple');
    // Does not erase a standalone article
    expect(normalizeAnswer('The')).toBe('the');
    expect(normalizeAnswer('A')).toBe('a');
    expect(normalizeAnswer('An')).toBe('an');
  });

  it('returns empty string for blank or punctuation-only input', () => {
    expect(normalizeAnswer('   ')).toBe('');
    expect(normalizeAnswer('...!!!???')).toBe('');
  });
});

describe('editDistance', () => {
  it('computes Levenshtein distance accurately', () => {
    expect(editDistance('', '')).toBe(0);
    expect(editDistance('abc', '')).toBe(3);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('melbourne', 'melbourne')).toBe(0);
    expect(editDistance('paris', 'pariz')).toBe(1);
    expect(editDistance('paris', 'pari')).toBe(1);
    expect(editDistance('paris', 'pariss')).toBe(1);
    expect(editDistance('kitten', 'sitting')).toBe(3);
  });
});

describe('maxEditDistance', () => {
  it('applies thresholds at lengths 4, 5, 9, and 10', () => {
    expect(maxEditDistance('rome')).toBe(0); // length 4
    expect(maxEditDistance('paris')).toBe(1); // length 5
    expect(maxEditDistance('melbourne')).toBe(1); // length 9
    expect(maxEditDistance('queensland')).toBe(2); // length 10
  });

  it('returns 0 for purely numeric strings of any length', () => {
    expect(isPurelyNumeric('25')).toBe(true);
    expect(isPurelyNumeric('1000000000')).toBe(true);
    expect(isPurelyNumeric('25a')).toBe(false);
    expect(maxEditDistance('25')).toBe(0);
    expect(maxEditDistance('10000')).toBe(0); // length 5
    expect(maxEditDistance('1234567890')).toBe(0); // length 10
  });
});

describe('matchAnswer', () => {
  it('matches across case, accents, punctuation, and leading articles', () => {
    expect(matchAnswer('ORANGE', ['Orange'])).toBe(true);
    expect(matchAnswer('creme brulee', ['Crème Brûlée'])).toBe(true);
    expect(matchAnswer('Crème brûlée!', ['creme brulee'])).toBe(true);
    expect(matchAnswer('The Platypus', ['platypus'])).toBe(true);
    expect(matchAnswer('platypus', ['A Platypus'])).toBe(true);
    expect(matchAnswer('An orange!', ['orange'])).toBe(true);
    expect(matchAnswer('twenty-five', ['twenty five'])).toBe(true);
  });

  it('enforces edit-distance thresholds at lengths 4, 5, 9, and 10', () => {
    // Length 4 ("rome"): max distance 0
    expect(matchAnswer('rome', ['rome'])).toBe(true);
    expect(matchAnswer('roma', ['rome'])).toBe(false); // distance 1

    // Length 5 ("paris"): max distance 1
    expect(matchAnswer('pariz', ['paris'])).toBe(true); // distance 1
    expect(matchAnswer('pari', ['paris'])).toBe(true); // distance 1
    expect(matchAnswer('parxx', ['paris'])).toBe(false); // distance 2

    // Length 9 ("melbourne"): max distance 1
    expect(matchAnswer('melborne', ['melbourne'])).toBe(true); // distance 1
    expect(matchAnswer('melborn', ['melbourne'])).toBe(false); // distance 2

    // Length 10 ("queensland"): max distance 2
    expect(matchAnswer('quensland', ['queensland'])).toBe(true); // distance 1
    expect(matchAnswer('quenslnd', ['queensland'])).toBe(true); // distance 2
    expect(matchAnswer('qunslnd', ['queensland'])).toBe(false); // distance 3
  });

  it('enforces numeric exactness for short and long numbers', () => {
    expect(matchAnswer('25', ['25'])).toBe(true);
    expect(matchAnswer('26', ['25'])).toBe(false);
    for (const wrong of ['-25', '2.5', '2/5', '2,5', 'twenty nine']) {
      expect(matchAnswer(wrong, ['25', 'twenty five']), wrong).toBe(false);
    }
    expect(matchAnswer('1966', ['1966'])).toBe(true);
    expect(matchAnswer('1967', ['1966'])).toBe(false);

    // Length 5 numeric: edit distance 1 must NOT match
    expect(matchAnswer('10000', ['10000'])).toBe(true);
    expect(matchAnswer('10001', ['10000'])).toBe(false);
    expect(matchAnswer('10,000', ['10000'])).toBe(true);

    // Length 10 numeric: edit distance 1 or 2 must NOT match
    expect(matchAnswer('1000000000', ['1000000000'])).toBe(true);
    expect(matchAnswer('1000000001', ['1000000000'])).toBe(false);
    expect(matchAnswer('1000000099', ['1000000000'])).toBe(false);

    // Embedded numbers in text must match exactly while allowing letter typos
    expect(matchAnswer('Apollo 13', ['Apollo 11'])).toBe(false);
    expect(matchAnswer('Apolo 11', ['Apollo 11'])).toBe(true);
  });

  it('supports multiple accepted answers', () => {
    const accepted25 = ['25', 'twenty five', 'twenty-five'];
    expect(matchAnswer('25', accepted25)).toBe(true);
    expect(matchAnswer('twenty five', accepted25)).toBe(true);
    expect(matchAnswer('twenty-five', accepted25)).toBe(true);
    expect(matchAnswer('twent five', accepted25)).toBe(true); // len 11, dist 1
    expect(matchAnswer('26', accepted25)).toBe(false);

    const acceptedPlatypus = ['platypus', 'duck-billed platypus'];
    expect(matchAnswer('platypus', acceptedPlatypus)).toBe(true);
    expect(matchAnswer('duck billed platipus', acceptedPlatypus)).toBe(true);
    expect(matchAnswer('echidna', acceptedPlatypus)).toBe(false);
  });

  it('rejects empty or punctuation-only submissions', () => {
    expect(matchAnswer('', ['orange'])).toBe(false);
    expect(matchAnswer('   ', ['orange'])).toBe(false);
    expect(matchAnswer('!!!', ['orange'])).toBe(false);
    expect(matchAnswer('', [''])).toBe(false);
  });

  it('returns detailed match metadata and prefers exact matches over fuzzy', () => {
    const exact = matchAnswerDetail('Melbourne!', ['melborne', 'Melbourne']);
    expect(exact).toEqual({
      matched: true,
      exact: true,
      matchedAccepted: 'Melbourne',
      distance: 0,
      normalized: 'melbourne',
    });

    const fuzzy = matchAnswerDetail('Melborne', ['Melbourne']);
    expect(fuzzy).toEqual({
      matched: true,
      exact: false,
      matchedAccepted: 'Melbourne',
      distance: 1,
      normalized: 'melborne',
    });

    const miss = matchAnswerDetail('Sydney', ['Melbourne']);
    expect(miss).toEqual({
      matched: false,
      exact: false,
      normalized: 'sydney',
    });
  });
});
