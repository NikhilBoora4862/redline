/**
 * isCrossReferenceLayout: does the filing replace "Item" headings with a Form 10-K cross-reference index?
 * Such filings (GE and Citigroup in the test set) are flagged and get no boundaries (Phase 2, option A).
 * Cases are real lines from tests/fixtures/phase2/layout-cases.json.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, until, type LayoutModule } from '../support/engine.ts';

const opts = until('layout');
const { cases } = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'phase2', 'layout-cases.json'), 'utf8')) as {
  cases: { name: string; source: string; lines: string[]; expected: boolean }[];
};

describe('isCrossReferenceLayout', () => {
  test('the case file has both GE and Citigroup index pages and a normal contents page', () => {
    assert.ok(cases.some((c) => c.source.startsWith('GE-') && c.expected));
    assert.ok(cases.some((c) => c.source.startsWith('C-') && c.expected));
    assert.ok(cases.some((c) => !c.expected && c.lines.some((l) => /^Item 1A\.?$/i.test(l))));
  });

  for (const c of cases) {
    test(`${c.name} -> ${c.expected}`, opts, async () => {
      const { isCrossReferenceLayout } = await loadEngine<LayoutModule>('layout');
      assert.equal(isCrossReferenceLayout(c.lines), c.expected);
    });
  }
});
