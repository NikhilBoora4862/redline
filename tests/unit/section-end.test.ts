/**
 * Section end rule (PLAN.md, Exact definitions, "Section end"): a section ends at its last content line,
 * excluding trailing page numbers, "Table of Contents" lines, running headers and separator lines.
 *
 * 1. The expected boundaries in tests/fixtures/phase2/boundaries.json obey the rule.
 * 2. The section finder applies the rule (TODO until extension/src/engine/section-end.ts exists; see tests/support/engine.ts).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, until, type SectionEndModule } from '../support/engine.ts';

const FIX = join(import.meta.dirname, '..', 'fixtures', 'phase2');
const boundaries = JSON.parse(readFileSync(join(FIX, 'boundaries.json'), 'utf8'));
const { cases } = JSON.parse(readFileSync(join(FIX, 'section-end-cases.json'), 'utf8')) as {
  cases: { filing: string; item: string; why: string; lines: string[]; documentLineCounts: Record<string, number>; expectedLastLine: number }[];
};

// Independent check of what must never be a section's last line.
const PAGE_BREAK_LINE = [
  /^\(?\d{1,3}\)?\.?$/, // "33", "44."
  /^\d{1,3}\s*[-–]\s*\d{1,3}$/, // "9-31"
  /^[a-z]{1,2}-\d{1,3}$/i, // "K-29", "F-3"
  /^-\s*\d{1,3}\s*-$/, // "- 5 -"
  /^page \d+$/i,
  /^(table of contents|index|back to contents|return to table of contents)$/i,
  /^[\s_\-–—=*.·•~]{3,}$/, // separator lines
  /^.{0,60}\bform 10-k\b.{0,20}?\s\d{1,3}$/i, // "2024 FORM 10-K 33"
  /^\d{1,3}\s.{0,60}\bform 10-k\b.{0,30}$/i, // "24 2024 FORM 10-K"
  /^.{0,60}\|\s*\d{1,3}$/, // "Apple Inc. | 2024 Form 10-K | 17"
];
const KNOWN_RUNNING_HEADERS = ['Alphabet Inc.', 'PROPERTIES', 'THE GOLDMAN SACHS GROUP, INC. AND SUBSIDIARIES'];

type Section = { status: string; startLine: number; endLine: number; last: string[] };
const sections: [string, string, Section][] = Object.entries(boundaries.filings as Record<string, { sections: Record<string, Section> }>).flatMap(
  ([id, f]) => Object.entries(f.sections).map(([item, s]): [string, string, Section] => [id, item, s]),
);

describe('expected boundaries obey the section end rule', () => {
  test('no section ends with a page number, footer, "Table of Contents" line or separator', () => {
    const bad = sections
      .filter(([, , s]) => s.status !== 'absent')
      .filter(([, , s]) => PAGE_BREAK_LINE.some((re) => re.test(s.last.at(-1)!.trim())))
      .map(([id, item, s]) => `${id} ${item}: "${s.last.at(-1)}"`);
    assert.deepEqual(bad, []);
  });

  test('no section ends with a known running header', () => {
    const bad = sections.filter(([, , s]) => s.status !== 'absent' && KNOWN_RUNNING_HEADERS.includes(s.last.at(-1)!)).map(([id, item]) => `${id} ${item}`);
    assert.deepEqual(bad, []);
  });

  test('the 7 boundaries corrected in review end where the reviewer said (1-based line numbers)', () => {
    const want: [string, string, number][] = [
      ['GE-2024-12-31', '3', 655],
      ['GE-2024-12-31', '1C', 612],
      ['GOOGL-2023-12-31', '7', 961],
      ['DUK-2024-12-31', '1C', 979],
      ['GS-2020-12-31', '7', 6015],
      ['BRK-B-2021-12-31', '3', 667],
      ['VNJA-2023-12-31', '3', 105],
    ];
    for (const [id, item, line] of want) assert.equal(boundaries.filings[id].sections[item].endLine + 1, line, `${id} ${item}`);
  });
});

describe('section end rule cases', () => {
  test('cases are well formed', () => {
    assert.ok(cases.length >= 10);
    for (const c of cases) {
      assert.ok(c.expectedLastLine >= 0 && c.expectedLastLine < c.lines.length, `${c.filing} ${c.item}`);
      assert.ok(!PAGE_BREAK_LINE.some((re) => re.test(c.lines[c.expectedLastLine]!.trim())), `${c.filing} ${c.item} expected end is a page-break line`);
    }
  });

  for (const c of cases) {
    test(`section finder trims ${c.filing} Item ${c.item}: ${c.why}`, until('section-end'), async () => {
      const { trimSectionEnd } = await loadEngine<SectionEndModule>('section-end');
      const counts = new Map<string, number>();
      for (const l of c.lines) counts.set(l, (counts.get(l) ?? 0) + 1);
      for (const [l, n] of Object.entries(c.documentLineCounts)) counts.set(l, n);
      assert.equal(trimSectionEnd(c.lines, 0, c.lines.length - 1, counts), c.expectedLastLine);
    });
  }
});

describe('countLines', () => {
  test('counts each exact line', until('section-end'), async () => {
    const { countLines } = await loadEngine<SectionEndModule>('section-end');
    assert.deepEqual([...countLines(['a', 'b', 'a', 'Alphabet Inc.', 'a'])].sort(), [['Alphabet Inc.', 1], ['a', 3], ['b', 1]]);
  });

  test('the section never shrinks past its heading line', until('section-end'), async () => {
    const { trimSectionEnd, countLines } = await loadEngine<SectionEndModule>('section-end');
    const lines = ['Item 3. Legal Proceedings', '12', 'Table of Contents'];
    assert.equal(trimSectionEnd(lines, 0, 2, countLines(lines)), 0);
  });
});
