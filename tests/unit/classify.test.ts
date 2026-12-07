/**
 * sectionBody: a section's text without its heading words. classifySection: present, not-required
 * (Item 1A or 1C says it is not required or not applicable) or pointer (PLAN.md "Pointer-only section").
 * Every expected value is what scripts/draft_boundaries.py returns.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, until, type ClassifyModule, type ItemId } from '../support/engine.ts';

const opts = until('classify');

describe('sectionBody', () => {
  test('drops the heading words, including a title on the same line', opts, async () => {
    const { sectionBody } = await loadEngine<ClassifyModule>('classify');
    assert.equal(sectionBody(['Item 1A. Risk Factors', 'Investing involves risk.'], 0, 1), 'Investing involves risk.');
    assert.equal(sectionBody(['ITEM 1A. RISK FACTORS. As a smaller reporting company, we are not required to provide this information.'], 0, 0), 'As a smaller reporting company, we are not required to provide this information.');
    assert.equal(sectionBody(['x', 'Item 3. Legal Proceedings', 'None.', 'y'], 1, 2), 'None.');
  });
});

describe('classifySection', () => {
  const cases: [string, ItemId, string, 'present' | 'not-required' | 'pointer'][] = [
    ['smaller reporting company, Item 1A', '1A', 'Smaller reporting companies are not required to provide the information required by this item.', 'not-required'],
    ['Item 1C "Not applicable." (Apple FY2023)', '1C', 'Not applicable.', 'not-required'],
    ['Item 3 "Not applicable." is a real (short) answer', '3', 'Not applicable.', 'present'],
    ['Item 3 "None."', '3', 'None.', 'present'],
    ['pointer to a note', '3', 'Refer to Note 15 – Contingencies.', 'pointer'],
    [
      'pointer: "Reference is made to" (Exxon Mobil Item 7)',
      '7',
      'Reference is made to the section entitled “Management’s Discussion and Analysis of Financial Condition and Results of Operations” in the Financial Section of this report.',
      'pointer',
    ],
    [
      'pointer: "appears on pages" (JPMorgan Item 7)',
      '7',
      'Management’s discussion and analysis of financial condition and results of operations, entitled “Management’s discussion and analysis,” appears on pages 50-160.',
      'pointer',
    ],
    [
      'short real Item 3',
      '3',
      'From time to time, we are involved in legal proceedings arising in the ordinary course of business. We are not currently a party to any material legal proceedings.',
      'present',
    ],
    ['a long section that mentions a note is not a pointer', '3', 'We are party to several lawsuits. '.repeat(20) + 'See Note 12 for more.', 'present'],
    ['"not required" late in a long Item 1A is not a not-required answer', '1A', 'Investing in our stock involves risk. '.repeat(12) + 'We are not required to update these factors.', 'present'],
  ];
  for (const [name, item, body, want] of cases) {
    test(name, opts, async () => {
      const { classifySection } = await loadEngine<ClassifyModule>('classify');
      assert.equal(classifySection(item, body), want);
    });
  }
});
