/**
 * PLAN.md "Sentence" and "Sentence rule". Sentences split after . ! ? (plus closing quotes or brackets) when
 * whitespace follows, and at line breaks; never after a single letter, a word with another period in it, or the
 * listed abbreviations; never inside a decimal number. A sentence of 8+ normalized tokens with no counterpart
 * (similarity >= 0.50) in the other version makes a pair reworded.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, until, type SentencesModule } from '../support/engine.ts';

const opts = until('sentences', 'normalize', 'similarity', 'thresholds');
const split = async (t: string) => (await loadEngine<SentencesModule>('sentences')).splitSentences(t);
const unmatched = async (a: string, b: string) => (await loadEngine<SentencesModule>('sentences')).hasUnmatchedSentence(a, b);

describe('splitSentences', () => {
  const cases: [string, string, string[]][] = [
    ['two plain sentences', 'Apple sells phones. It also sells laptops.', ['Apple sells phones.', 'It also sells laptops.']],
    ['U.S. does not split', 'Sales in the U.S. grew this year. Sales in Europe fell.', ['Sales in the U.S. grew this year.', 'Sales in Europe fell.']],
    ['Inc. does not split', 'Epic Games, Inc. filed a lawsuit. The Company disagrees.', ['Epic Games, Inc. filed a lawsuit.', 'The Company disagrees.']],
    ['Corp. does not split', 'Exxon Mobil Corp. reported results. Costs rose.', ['Exxon Mobil Corp. reported results.', 'Costs rose.']],
    ['No. does not split', 'See Proposal No. 2 in the proxy. Other text follows.', ['See Proposal No. 2 in the proxy.', 'Other text follows.']],
    ['lowercase "no." at the end of a sentence splits', 'The answer was no. The vote failed.', ['The answer was no.', 'The vote failed.']],
    ['decimals do not split', 'Revenue grew 3.5% to $1.2 billion. Margins fell to 4.25 percent.', ['Revenue grew 3.5% to $1.2 billion.', 'Margins fell to 4.25 percent.']],
    ['a decimal at the end of a sentence', 'The ratio was 1.5. It rose.', ['The ratio was 1.5.', 'It rose.']],
    ['e.g. does not split', 'Some products, e.g. phones, are sold online. Others are not.', ['Some products, e.g. phones, are sold online.', 'Others are not.']],
    ['abbreviated month does not split', 'On Dec. 31, 2024 the plan ended. A new plan began.', ['On Dec. 31, 2024 the plan ended.', 'A new plan began.']],
    ['initials do not split', 'J. Smith joined the board. She chairs the audit committee.', ['J. Smith joined the board.', 'She chairs the audit committee.']],
    ['closing quote after the period', 'The court called it “final.” The Company appealed.', ['The court called it “final.”', 'The Company appealed.']],
    ['closing bracket after the period', 'It is described below (see Note 15.) Nothing else changed.', ['It is described below (see Note 15.)', 'Nothing else changed.']],
    ['question and exclamation marks', 'Is it done? Yes! It is.', ['Is it done?', 'Yes!', 'It is.']],
    ['line breaks end a sentence', 'Epic Games\nEpic Games, Inc. filed a lawsuit.', ['Epic Games', 'Epic Games, Inc. filed a lawsuit.']],
    ['no final period', 'A sentence without an end', ['A sentence without an end']],
    ['empty', '', []],
    ['whitespace only', ' \n ', []],
  ];
  for (const [name, input, want] of cases) {
    test(name, opts, async () => assert.deepEqual(await split(input), want));
  }
});

describe('hasUnmatchedSentence', () => {
  const BASE =
    'The Company relies on outsourcing partners in Asia to manufacture most of its products. ' +
    'These partners are concentrated in a small number of locations. ' +
    'A disruption at any one of them could delay shipments for several months.';

  test('identical text -> false', opts, async () => assert.equal(await unmatched(BASE, BASE), false));

  test('an added sentence of 8 or more tokens -> true', opts, async () => {
    assert.equal(await unmatched(BASE, `${BASE} New export controls on advanced chips could also restrict sales in China.`), true);
  });

  test('a removed sentence of 8 or more tokens -> true', opts, async () => {
    assert.equal(await unmatched(`${BASE} New export controls on advanced chips could also restrict sales in China.`, BASE), true);
  });

  test('an added sentence of fewer than 8 tokens -> false', opts, async () => {
    assert.equal(await unmatched(BASE, `${BASE} Costs may rise.`), false);
  });

  test('sentences reordered -> false', opts, async () => {
    const reordered =
      'A disruption at any one of them could delay shipments for several months. ' +
      'The Company relies on outsourcing partners in Asia to manufacture most of its products. ' +
      'These partners are concentrated in a small number of locations.';
    assert.equal(await unmatched(BASE, reordered), false);
  });

  test('a sentence lightly reworded still has its counterpart -> false', opts, async () => {
    const edited = BASE.replace('several months', 'several weeks or months');
    assert.equal(await unmatched(BASE, edited), false);
  });

  test('a sentence replaced by an unrelated one -> true', opts, async () => {
    const replaced = BASE.replace('A disruption at any one of them could delay shipments for several months.', 'Our retail stores face rising rents and labor costs in major cities worldwide.');
    assert.equal(await unmatched(BASE, replaced), true);
  });
});
