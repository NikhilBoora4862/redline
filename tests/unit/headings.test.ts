/**
 * headingItem: which item a line is a heading for. isTocEntry: whether that heading is a table-of-contents entry
 * rather than the real section start. Lines come from real filings where noted; every expected value is what
 * scripts/draft_boundaries.py returns.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, until, type HeadingsModule } from '../support/engine.ts';

const opts = until('headings');

describe('headingItem', () => {
  const cases: [string, string | null][] = [
    ['Item 1A. Risk Factors', '1A'],
    ['ITEM 7.MANAGEMENT’S DISCUSSION AND ANALYSIS', '7'], // Alphabet: no space after the period
    ['Item 1C', '1C'],
    ['Part I, Item 3. Legal Proceedings', '3'],
    ['PART II — ITEM 7. MANAGEMENT’S DISCUSSION', '7'],
    ['Items 1 and 2. Business and Properties', '1'],
    ['ITEM 7A. QUANTITATIVE AND QUALITATIVE DISCLOSURES', '7A'],
    ['Item 10.', '10'],
    ['Item 1A Risk Factors', '1A'],
    ['Itemized deductions', null],
    ['Risk Factors', null],
    [
      'Item 7 of this report contains a discussion of our results of operations, which should be read together with the consolidated financial statements and notes included elsewhere in this Annual Report on Form 10-K for the year.',
      null, // a long sentence that starts with "Item 7" is not a heading
    ],
    [
      'Item 1A. Risk Factors. As a smaller reporting company, as defined by Rule 12b-2 of the Exchange Act, we are not required to provide the information otherwise required under this item, and we have elected not to do so.',
      '1A', // a long line is a heading when the item's title follows the number
    ],
  ];
  for (const [line, want] of cases) {
    test(`${JSON.stringify(line.slice(0, 50))} -> ${want}`, opts, async () => {
      const { headingItem } = await loadEngine<HeadingsModule>('headings');
      assert.equal(headingItem(line), want);
    });
  }
});

describe('isTocEntry', () => {
  const cases: [string, string[], number, string, boolean][] = [
    ['Apple: contents entry split over lines', ['TABLE OF CONTENTS', 'Page', 'Part I', 'Item 1.', 'Business', '1', 'Item 1A.', 'Risk Factors', '5', 'Item 1B.', 'Unresolved Staff Comments', '17'], 6, '1A', true],
    ['JPMorgan: title ends with a period, pages are a range', ['Distribution of assets', '315-319', 'Item 1A.', 'Risk Factors.', '9-31', 'Item 1B.', 'Unresolved Staff Comments.', '32'], 2, '1A', true],
    ['contents entry on one line with its page number', ['Item 1A. Risk Factors 9'], 0, '1A', true],
    [
      'real heading followed by text',
      ['Item 1A. Risk Factors', 'The Company’s business, reputation, results of operations, financial condition and stock price can be affected by a number of factors.'],
      0,
      '1A',
      false,
    ],
    ['short real section ("None.") is not a contents entry', ['Item 3. Legal Proceedings', 'None.', 'Item 4. Mine Safety Disclosures', 'Not applicable.'], 0, '3', false],
    [
      'real heading with its title on the next line',
      ['Item 7.', 'Management’s Discussion and Analysis of Financial Condition and Results of Operations', 'The following discussion should be read in conjunction with the consolidated financial statements and accompanying notes.'],
      0,
      '7',
      false,
    ],
  ];
  for (const [name, lines, i, item, want] of cases) {
    test(name, opts, async () => {
      const { isTocEntry } = await loadEngine<HeadingsModule>('headings');
      assert.equal(isTocEntry(lines, i, item), want);
    });
  }
});
