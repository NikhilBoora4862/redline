/**
 * findSections on small made-up filings. Expected values are what scripts/draft_boundaries.py returns for the same lines.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, until, type FoundSection, type SectionsModule } from '../support/engine.ts';

const opts = until('sections', 'headings', 'section-end', 'classify', 'layout');
const P = 'Our business is subject to many risks, and the following paragraphs describe the ones we believe are most important to investors today.';

// prettier-ignore
const NORMAL = [
  'ACME WIDGETS, INC.', 'TABLE OF CONTENTS', 'Part I',
  'Item 1.', 'Business', '3', 'Item 1A.', 'Risk Factors', '5', 'Item 1B.', 'Unresolved Staff Comments', '9', 'Item 1C.', 'Cybersecurity', '9',
  'Item 2.', 'Properties', '10', 'Item 3.', 'Legal Proceedings', '10', 'Item 4.', 'Mine Safety Disclosures', '10',
  'Part II', 'Item 7.', 'Management’s Discussion and Analysis of Financial Condition and Results of Operations', '12', 'Item 7A.', 'Quantitative and Qualitative Disclosures About Market Risk', '20',
  'PART I', 'Item 1. Business', 'Acme makes widgets. '.repeat(10).trim(),
  'Item 1A. Risk Factors', P, 'Risks Related to Our Business', P.repeat(3), '8', 'Acme Widgets, Inc. | 2024 Form 10-K | 8', // 34-39
  'Item 1B. Unresolved Staff Comments', 'None.',
  'Item 1C. Cybersecurity', 'Our board oversees cybersecurity risk through its audit committee, which receives quarterly reports from our chief information security officer about threats and incidents.', // 42-43
  'Item 2. Properties', 'We lease our headquarters in Springfield.',
  'Item 3. Legal Proceedings', 'Refer to Note 9 – Commitments and Contingencies.', // 46-47
  'Item 4. Mine Safety Disclosures', 'Not applicable.',
  'PART II', 'Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations', 'Overview', P.repeat(4), '12', // 51-54
  'Item 7A. Quantitative and Qualitative Disclosures About Market Risk', 'We are exposed to interest rate risk.',
];

function found(r: ReturnType<SectionsModule['findSections']>, item: '1A' | '1C' | '3' | '7'): FoundSection {
  assert.equal(r.flagged, false);
  if (r.flagged) throw new Error('flagged');
  const s = r.sections[item];
  assert.notEqual(s.status, 'absent', `Item ${item} not found`);
  return s as FoundSection;
}

describe('findSections', () => {
  test('finds real headings after the contents page and trims page numbers and footers at the end', opts, async () => {
    const { findSections } = await loadEngine<SectionsModule>('sections');
    const r = findSections(NORMAL, '2024-12-31');
    const want = { '1A': ['present', 34, 37], '1C': ['present', 42, 43], '3': ['pointer', 46, 47], '7': ['present', 51, 53] } as const;
    for (const [item, [status, start, end]] of Object.entries(want)) {
      const s = found(r, item as keyof typeof want);
      assert.deepEqual([s.status, s.startLine, s.endLine], [status, start, end], `Item ${item}`);
      assert.equal(s.item, item);
      assert.equal(s.text, NORMAL.slice(start, end + 1).join('\n'));
    }
  });

  test('a missing Item 1C is absent, and marked required-but-missing only from fiscal years ending 2023-12-15', opts, async () => {
    const { findSections } = await loadEngine<SectionsModule>('sections');
    const lines = NORMAL.filter((l, i) => i !== 42 && i !== 43);
    for (const [date, required] of [['2024-12-31', true], ['2023-12-15', true], ['2023-12-14', false], ['2022-12-31', false]] as const) {
      const r = findSections(lines, date);
      assert.equal(r.flagged, false);
      if (!r.flagged) assert.deepEqual(r.sections['1C'], { item: '1C', status: 'absent', requiredButMissing: required }, date);
    }
  });

  test('a smaller reporting company’s Item 1A is not-required', opts, async () => {
    const { findSections } = await loadEngine<SectionsModule>('sections');
    const lines = [...NORMAL.slice(0, 35), 'As a smaller reporting company, we are not required to provide the information required by this Item.', ...NORMAL.slice(40)];
    const s = found(findSections(lines, '2024-12-31'), '1A');
    assert.deepEqual([s.status, s.startLine, s.endLine], ['not-required', 34, 35]);
  });

  test('a cross-reference layout is flagged and returns no boundaries', opts, async () => {
    const { findSections } = await loadEngine<SectionsModule>('sections');
    const { cases } = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'phase2', 'layout-cases.json'), 'utf8')) as { cases: { source: string; lines: string[] }[] };
    for (const c of cases.filter((x) => x.source.startsWith('GE-2024-12-31 lines 2170'))) {
      const r = findSections(c.lines, '2024-12-31');
      assert.deepEqual(r, { flagged: true, reason: 'cross-reference-layout' });
      assert.equal('sections' in r, false);
    }
  });
});
