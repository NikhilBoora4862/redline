/**
 * normalizeTokens: PLAN.md "Normalized text" and "Stop words". Lowercase; item numbers removed; dates, dollar
 * amounts, percentages and other numbers become placeholder tokens that are kept and counted; a possessive 's is
 * dropped; tokens are runs of letters, digits and underscores. Stop words stay in the token sequence (they are
 * removed only when a cosine is computed).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, until, type NormalizeModule } from '../support/engine.ts';

const opts = until('normalize');
const tokens = async (text: string) => (await loadEngine<NormalizeModule>('normalize')).normalizeTokens(text);

const cases: [string, string, string[]][] = [
  ['worked example 5, last year', 'Revenue grew 5% to $383 billion in 2023.', ['revenue', 'grew', '_pct_', 'to', '_money_', 'in', '_num_']],
  ['worked example 5, this year', 'Revenue grew 7% to $391 billion in 2024.', ['revenue', 'grew', '_pct_', 'to', '_money_', 'in', '_num_']],
  // dates
  ['full date', 'September 28, 2024', ['_date_']],
  ['abbreviated month and year', 'Sept. 2024', ['_date_']],
  ['month and day', 'March 25', ['_date_']],
  ['month and year', 'in May 2024', ['in', '_date_']],
  ['abbreviated full date', 'Dec. 31, 2025', ['_date_']],
  ['numeric date', '9/28/2024', ['_date_']],
  ['date inside a sentence', 'On March 25, 2024, the Commission announced', ['on', '_date_', 'the', 'commission', 'announced']],
  ['a month name alone is a word', 'The Company may incur costs in March.', ['the', 'company', 'may', 'incur', 'costs', 'in', 'march']],
  ['a year alone is a number, not a date', 'during 2024 compared to 2023', ['during', '_num_', 'compared', 'to', '_num_']],
  // money
  ['dollars with a scale word', '$1.2 billion', ['_money_']],
  ['dollars', '$391', ['_money_']],
  ['dollars with a space, as in tables', '$ 29,915', ['_money_']],
  ['cents', '$0.24 per share', ['_money_', 'per', 'share']],
  ['other currencies are plain numbers', '€14.2 billion', ['_num_', 'billion']],
  // percentages
  ['percent sign', '5.2%', ['_pct_']],
  ['percent word', '12 percent', ['_pct_']],
  // numbers
  ['thousands separators', '1,234,567 shares', ['_num_', 'shares']],
  ['fiscal year', 'fiscal 2024', ['fiscal', '_num_']],
  ['number after a hyphen', 'COVID-19', ['covid', '_num_']],
  ['letters and digits together stay a word', '5G networks', ['5g', 'networks']],
  ['model numbers', 'iPhone 16 Pro', ['iphone', '_num_', 'pro']],
  ['week counts', '52- or 53-week period', ['_num_', 'or', '_num_', 'week', 'period']],
  // item numbers
  ['item reference removed', 'See Part I, Item 1A, Risk Factors.', ['see', 'part', 'i', 'risk', 'factors']],
  ['several items removed', 'Items 7 and 7A', []],
  ['item with letter removed', 'Item 7A.', []],
  ['the word item stays', 'each line item', ['each', 'line', 'item']],
  // words
  ['curly possessive', 'the Company’s products', ['the', 'company', 'products']],
  ['straight possessive', "Apple's results", ['apple', 'results']],
  ['plural possessive', 'suppliers’ operations', ['suppliers', 'operations']],
  ['punctuation is not a token', 'U.S. Department of Justice (the “DOJ”)', ['u', 's', 'department', 'of', 'justice', 'the', 'doj']],
  ['letters outside English', 'Société Générale', ['société', 'générale']],
  ['empty', '', []],
  ['punctuation only', '— • —', []],
];

describe('normalizeTokens', () => {
  for (const [name, input, want] of cases) {
    test(`${name}: ${JSON.stringify(input)}`, opts, async () => assert.deepEqual(await tokens(input), want));
  }

  test('a year-only change gives identical token sequences', opts, async () => {
    assert.deepEqual(
      await tokens('The Company settled certain matters during the fourth quarter of 2023.'),
      await tokens('The Company settled certain matters during the fourth quarter of 2024.'),
    );
  });
});

describe('STOP_WORDS', () => {
  const plan = readFileSync(join(import.meta.dirname, '..', '..', 'PLAN.md'), 'utf8');
  const row = plan.split('\n').find((l) => l.startsWith('| Stop words |'));
  const listed = /\((\d+) words\): (.*?)\. Negations/.exec(row ?? '');

  test('PLAN.md lists the stop words', () => {
    assert.ok(listed, 'PLAN.md has a "Stop words" row with the list');
    assert.equal(listed[2]!.split(', ').length, Number(listed[1]));
  });

  test('the extension uses exactly the PLAN.md list', opts, async () => {
    const { STOP_WORDS } = await loadEngine<NormalizeModule>('normalize');
    assert.deepEqual([...STOP_WORDS].sort(), listed![2]!.split(', ').sort());
  });

  test('PLAN.md\'s list has no negation words', () => {
    const listedWords = listed![2]!.split(', ');
    for (const w of ['no', 'not', 'nor', 'never', 'none', 'without', 'cannot', 'neither', 'nothing', 'nobody', 'nowhere']) {
      assert.ok(!listedWords.includes(w), `${w} is a negation and must not be a stop word`);
    }
    assert.deepEqual(listedWords.filter((w) => /n['’]?t$/.test(w)), [], "no n't forms");
  });

  test('negations and modal verbs are not stop words', opts, async () => {
    const { STOP_WORDS } = await loadEngine<NormalizeModule>('normalize');
    for (const w of ['no', 'not', 'nor', 'never', 'none', 'without', 'cannot', 'isn', 't', 'may', 'might', 'can', 'could', 'will', 'would', 'shall', 'should', 'must']) {
      assert.ok(!STOP_WORDS.has(w), `${w} must be kept`);
    }
  });

  test('placeholders are never stop words', opts, async () => {
    const { STOP_WORDS } = await loadEngine<NormalizeModule>('normalize');
    for (const w of ['_date_', '_money_', '_pct_', '_num_']) assert.ok(!STOP_WORDS.has(w));
  });
});

describe('negations survive normalization', () => {
  const pairs: [string, string][] = [
    ['The Company is not currently subject to any material legal proceedings.', 'The Company is currently subject to material legal proceedings.'],
    ['is not currently subject to', 'is currently subject to'],
    ['The Company isn’t currently subject to', 'The Company is currently subject to'],
    ["The Company can't guarantee supply", 'The Company can guarantee supply'],
    ['The Company cannot guarantee supply', 'The Company can guarantee supply'],
    ['There is no assurance', 'There is assurance'],
    ['It never failed', 'It failed'],
    ['without approval', 'with approval'],
  ];
  for (const [a, b] of pairs) {
    test(`${JSON.stringify(a)} and ${JSON.stringify(b)} stay different`, opts, async () => {
      assert.notDeepEqual(await tokens(a), await tokens(b));
    });
  }
});
