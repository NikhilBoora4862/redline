/**
 * compareFilings and sectionState: PLAN.md "New section" rules (a)-(d), "Section change score", "Moved", and the
 * side panel's display order. Made-up filings; the real Apple and Tesla pairs are in tests/acceptance/phase3.test.ts.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ITEMS,
  loadEngine,
  until,
  type CompareModule,
  type Comparison,
  type ItemId,
  type SectionComparison,
  type SectionState,
  type SectionStatus,
} from '../support/engine.ts';

const opts = until('compare', 'paragraph-match', 'paragraphs', 'similarity', 'normalize', 'score', 'word-diff', 'thresholds', 'sections');

// ------------------------------------------------------------------ sectionState: every combination

describe('sectionState (PLAN.md "New section" rules)', () => {
  const S: SectionStatus[] = ['present', 'not-required', 'pointer', 'absent'];
  // [current, prior, requiredButMissing] -> state
  const table: [SectionStatus, SectionStatus, boolean, SectionState][] = [
    // (a) this year absent
    ['absent', 'present', true, 'required-but-missing'],
    ['absent', 'not-required', true, 'required-but-missing'],
    ['absent', 'pointer', true, 'required-but-missing'],
    ['absent', 'absent', true, 'required-but-missing'],
    ['absent', 'present', false, 'not-in-this-year'],
    ['absent', 'pointer', false, 'not-in-this-year'],
    ['absent', 'not-required', false, 'absent'],
    ['absent', 'absent', false, 'absent'],
    // (b) this year not required
    ['not-required', 'present', false, 'not-in-this-year'],
    ['not-required', 'pointer', false, 'not-in-this-year'],
    ['not-required', 'not-required', false, 'not-required'],
    ['not-required', 'absent', false, 'not-required'],
    // (c) this year pointer-only
    ['pointer', 'present', false, 'pointer-only'],
    ['pointer', 'not-required', false, 'pointer-only'],
    ['pointer', 'pointer', false, 'pointer-only'],
    ['pointer', 'absent', false, 'pointer-only'],
    // (d) this year present
    ['present', 'present', false, 'compared'],
    ['present', 'pointer', false, 'pointer-only'],
    ['present', 'absent', false, 'new-section'],
    ['present', 'not-required', false, 'new-section'],
  ];

  test('the table covers every pair of statuses', () => {
    for (const c of S) for (const p of S) assert.ok(table.some(([a, b]) => a === c && b === p), `${c}/${p}`);
  });

  for (const [current, prior, rbm, want] of table) {
    test(`this year ${current}, last year ${prior}${rbm ? ', 1C required' : ''} -> ${want}`, until('compare'), async () => {
      const { sectionState } = await loadEngine<CompareModule>('compare');
      assert.equal(sectionState(current, prior, rbm), want);
    });
  }
});

// ------------------------------------------------------------------ made-up filings

const HEADINGS: Record<ItemId, string> = {
  '1A': 'Item 1A. Risk Factors',
  '1C': 'Item 1C. Cybersecurity',
  '3': 'Item 3. Legal Proceedings',
  '7': 'Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations',
};

const P = {
  supply: 'Our suppliers in Asia manufacture most components for our phones and laptops.',
  supplyMore: 'Our suppliers in Asia and India manufacture many components for our phones, tablets and laptops.',
  tariff: 'New tariffs on imported steel could raise the cost of building data centers.',
  cyber: 'Hackers frequently attempt to breach our networks and steal customer records.',
  rates: 'Higher interest rates could increase our borrowing costs and reduce consumer demand.',
  board: 'The audit committee of the board oversees the cybersecurity program each quarter.',
  lawsuit: 'A shareholder lawsuit filed in Delaware alleges that the directors breached their duties.',
  sales2023: 'Net sales increased during 2023 because customers bought more laptops and phones.',
  sales2024: 'Net sales increased during 2024 because customers bought more laptops and phones.',
  margin: 'Gross margin improved because component costs declined and the product mix changed.',
};

function filing(sections: Partial<Record<ItemId, string[]>>): string[] {
  const lines = ['ANNUAL REPORT ON FORM 10-K', 'For the fiscal year ended December 31.'];
  for (const item of ITEMS) {
    const body = sections[item];
    if (body) lines.push(HEADINGS[item], ...body);
  }
  lines.push('Item 8. Financial Statements and Supplementary Data', 'The financial statements follow on the next pages of this report.');
  return lines;
}

const CROSS_REFERENCE = [
  'Form 10-K Cross-Reference Index',
  'Item 1A. Risk Factors 26-33',
  'Item 1C. Cybersecurity 34-35',
  'Item 3. Legal Proceedings 36',
  'Item 7. Management’s Discussion and Analysis 40-60',
];

const POINTER = 'See Note 15, Commitments and Contingencies, which is incorporated herein by reference.';

async function compare(current: string[], prior: string[], currentDate = '2025-12-31', priorDate = '2024-12-31'): Promise<Comparison> {
  const { compareFilings } = await loadEngine<CompareModule>('compare');
  return compareFilings({ lines: current, reportDate: currentDate }, { lines: prior, reportDate: priorDate });
}

function section(c: Comparison, item: ItemId): SectionComparison {
  assert.equal(c.kind, 'compared');
  return (c as Extract<Comparison, { kind: 'compared' }>).sections[item];
}

describe('compareFilings', () => {
  test('a flagged filing this year flags the whole comparison', opts, async () => {
    const normal = filing({ '1A': [P.supply] });
    assert.deepEqual(await compare([...CROSS_REFERENCE, ...normal], normal), { kind: 'flagged', which: 'current' });
    assert.deepEqual(await compare(normal, [...CROSS_REFERENCE, ...normal]), { kind: 'flagged', which: 'prior' });
    assert.deepEqual(await compare([...CROSS_REFERENCE, ...normal], [...CROSS_REFERENCE, ...normal]), { kind: 'flagged', which: 'both' });
  });

  test('a normal comparison: kinds, counts, score and display order', opts, async () => {
    const prior = filing({ '1A': [P.supply, P.tariff, P.cyber, P.rates] });
    const current = filing({ '1A': [P.supplyMore, P.cyber, P.lawsuit, P.rates] });
    const s = section(await compare(current, prior), '1A');
    assert.equal(s.state, 'compared');
    assert.equal(s.currentStatus, 'present');
    assert.equal(s.priorStatus, 'present');
    assert.deepEqual(s.counts, { unchanged: 2, reworded: 1, added: 1, deleted: 1, moved: 0 });
    assert.deepEqual(
      s.paragraphs.map((p) => [p.kind, p.oldText, p.newText]),
      [
        ['reworded', P.supply, P.supplyMore],
        ['deleted', P.tariff, null], // right after the paragraph paired with the old paragraph before it (supply)
        ['unchanged', P.cyber, P.cyber],
        ['added', null, P.lawsuit],
        ['unchanged', P.rates, P.rates],
      ],
    );
    assert.ok(Number.isInteger(s.score) && s.score! > 0 && s.score! < 100, `score ${s.score}`);
    const reworded = s.paragraphs[0]!;
    assert.ok(reworded.diff && reworded.diff.length > 1, 'a reworded paragraph has a word diff');
    assert.ok(reworded.similarity! >= 0.5 && reworded.similarity! < 0.95);
    assert.equal(s.paragraphs[2]!.diff, null, 'identical text has no diff');
    assert.equal(s.paragraphs[1]!.similarity, null);
  });

  test('deleted paragraphs with no matched paragraph before them come first', opts, async () => {
    const prior = filing({ '1A': [P.tariff, P.supply] });
    const current = filing({ '1A': [P.supply, P.cyber] });
    const s = section(await compare(current, prior), '1A');
    assert.deepEqual(s.paragraphs.map((p) => p.kind), ['deleted', 'unchanged', 'added']);
  });

  test('identical sections score 0; only numbers changed is unchanged with minor edits', opts, async () => {
    const prior = filing({ '7': [P.sales2023, P.margin] });
    const current = filing({ '7': [P.sales2024, P.margin] });
    const s = section(await compare(current, prior), '7');
    assert.equal(s.score, 0);
    assert.deepEqual(s.counts, { unchanged: 2, reworded: 0, added: 0, deleted: 0, moved: 0 });
    assert.equal(s.paragraphs[0]!.minorEdits, true);
    assert.ok(s.paragraphs[0]!.diff, 'the changed year can be shown');
    assert.equal(s.paragraphs[1]!.minorEdits, false);
  });

  test('a moved paragraph is counted and marked', opts, async () => {
    const prior = filing({ '1A': [P.supply, P.cyber, P.tariff] });
    const current = filing({ '1A': [P.cyber, P.tariff, P.supply] });
    const s = section(await compare(current, prior), '1A');
    assert.deepEqual(s.counts, { unchanged: 3, reworded: 0, added: 0, deleted: 0, moved: 1 });
    assert.deepEqual(s.paragraphs.map((p) => p.moved), [false, false, true]);
    assert.equal(s.score, 0, 'moving a paragraph does not change the words');
  });

  test('Item 1C new this year (last year: not applicable) -> New section, no score, plain paragraphs', opts, async () => {
    const prior = filing({ '1A': [P.supply], '1C': ['Not applicable.'] });
    const current = filing({ '1A': [P.supply], '1C': [P.board, P.cyber] });
    const s = section(await compare(current, prior, '2025-12-31', '2023-09-30'), '1C');
    assert.equal(s.state, 'new-section');
    assert.equal(s.priorStatus, 'not-required');
    assert.equal(s.score, null);
    assert.equal(s.counts, null);
    assert.deepEqual(s.paragraphs.map((p) => [p.kind, p.oldText, p.newText]), [
      ['new', null, P.board],
      ['new', null, P.cyber],
    ]);
  });

  test('Item 1C absent last year -> New section', opts, async () => {
    const s = section(await compare(filing({ '1C': [P.board] }), filing({ '1A': [P.supply] }), '2025-12-31', '2022-12-31'), '1C');
    assert.equal(s.state, 'new-section');
    assert.equal(s.priorStatus, 'absent');
  });

  test('pointer-only: no score, pointer text without the heading', opts, async () => {
    const s = section(await compare(filing({ '3': [POINTER] }), filing({ '3': [P.lawsuit] })), '3');
    assert.equal(s.state, 'pointer-only');
    assert.equal(s.score, null);
    assert.deepEqual(s.pointerText, { current: POINTER, prior: null });
    assert.deepEqual(s.paragraphs, []);
  });

  test('pointer-only last year, content this year: no score, last year’s pointer text', opts, async () => {
    const s = section(await compare(filing({ '3': [P.lawsuit] }), filing({ '3': [POINTER] })), '3');
    assert.equal(s.state, 'pointer-only');
    assert.equal(s.score, null);
    assert.deepEqual(s.pointerText, { current: null, prior: POINTER });
  });

  test('not required this year (smaller company)', opts, async () => {
    const s = section(await compare(filing({ '1A': ['Not required for smaller reporting companies.'] }), filing({ '1A': ['Not applicable.'] })), '1A');
    assert.equal(s.state, 'not-required');
    assert.equal(s.score, null);
  });

  test('required but missing Item 1C (fiscal year ending on or after December 15, 2023)', opts, async () => {
    const s = section(await compare(filing({ '1A': [P.supply] }), filing({ '1A': [P.supply] }), '2023-12-31', '2022-12-31'), '1C');
    assert.equal(s.state, 'required-but-missing');
    assert.equal(s.score, null);
  });

  test('Item 1C absent before it was required -> absent', opts, async () => {
    const s = section(await compare(filing({ '1A': [P.supply] }), filing({ '1A': [P.supply] }), '2023-09-30', '2022-09-30'), '1C');
    assert.equal(s.state, 'absent');
  });

  test('a section in last year’s report but not this year’s', opts, async () => {
    const s = section(await compare(filing({ '1A': [P.supply] }), filing({ '1A': [P.supply], '3': [P.lawsuit] })), '3');
    assert.equal(s.state, 'not-in-this-year');
    assert.equal(s.score, null);
  });

  test('every section is present in the result', opts, async () => {
    const c = await compare(filing({ '1A': [P.supply] }), filing({ '1A': [P.supply] }));
    assert.equal(c.kind, 'compared');
    assert.deepEqual(Object.keys((c as Extract<Comparison, { kind: 'compared' }>).sections).sort(), [...ITEMS].sort());
  });

  test('section similarity: 1 when identical after normalization, below 1 when a score rounds to 0 but text changed', opts, async () => {
    const same = section(await compare(filing({ '7': [P.sales2024, P.margin] }), filing({ '7': [P.sales2023, P.margin] })), '7');
    assert.equal(same.similarity, 1);
    assert.equal(same.score, 0);
    const many = [P.supply, P.tariff, P.cyber, P.rates, P.board, P.lawsuit, P.margin, P.sales2023];
    const long = Array.from({ length: 30 }, (_, i) => many[i % many.length]!.replace('.', ` (part ${String.fromCharCode(97 + (i % 26))}).`));
    const tiny = section(await compare(filing({ '1A': [...long, 'One more short sentence was added at the end here.'] }), filing({ '1A': long })), '1A');
    assert.equal(tiny.score, 0);
    assert.ok(tiny.similarity! < 1 && tiny.similarity! >= 0.995, `similarity ${tiny.similarity}`);
    assert.equal(tiny.counts!.added, 1);
    const pointer = section(await compare(filing({ '3': [POINTER] }), filing({ '3': [P.lawsuit] })), '3');
    assert.equal(pointer.similarity, null);
  });
});
