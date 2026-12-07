/**
 * Phase 3 acceptance test (npm run test:phase3). Uses the cached test filings (.cache/filings, downloaded by
 * npm run fetch-filings or by the Phase 2 acceptance test).
 *
 * 1. The two real consecutive-year pairs (Apple FY2024/FY2023, Tesla FY2025/FY2024) give the results written down
 *    in tests/fixtures/phase3/expected-sections.json before any matcher code existed. If one differs: stop and
 *    show Nikhil; never edit an expectation to make it pass.
 * 2. Timing: the whole pipeline (decode, lines, sections, paragraphs, matching, scores, word diffs) on the largest
 *    pairs. Reported, not pass/fail. PLAN.md asks for a cached comparison to render in under 5 seconds.
 */
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cachedPath, ensurePhase2Filings, loadPhase2Filings } from '../support/phase2-filings.ts';
import {
  loadEngine,
  loadSource,
  until,
  type PanelTextModule,
  type CompareModule,
  type Comparison,
  type DecodeModule,
  type DisplayParagraph,
  type ItemId,
  type ParagraphCounts,
  type SectionComparison,
  type SectionState,
  type TextLinesModule,
} from '../support/engine.ts';

interface ExpectedParagraph {
  label: 'unchanged' | 'reworded' | 'added' | 'deleted';
  newStartsWith?: string;
  oldStartsWith?: string;
  moved?: boolean;
  minorEdits?: boolean;
  why: string;
}
interface ExpectedCase {
  current: string;
  prior: string;
  item: ItemId;
  state: SectionState;
  score: number | 'above 0' | 'any' | null;
  /** How the side panel shows the score (PLAN.md "Change score display"), e.g. "under 1 out of 100". */
  scoreShown?: string;
  counts?: Partial<ParagraphCounts>;
  paragraphs?: ExpectedParagraph[];
  why?: string;
}
const expected = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'phase3', 'expected-sections.json'), 'utf8')) as {
  cases: ExpectedCase[];
  timing: { name: string; current: string; prior: string; items: ItemId[] }[];
};
const filings = new Map(loadPhase2Filings().map((f) => [f.id, f]));
const opts = until('decode', 'text-lines', 'sections', 'compare', 'paragraph-match', 'paragraphs', 'similarity', 'normalize', 'score', 'word-diff', 'thresholds');

async function linesOf(id: string): Promise<string[]> {
  const { decodeFiling } = await loadEngine<DecodeModule>('decode');
  const { extractLines } = await loadEngine<TextLinesModule>('text-lines');
  return extractLines(decodeFiling(readFileSync(cachedPath(filings.get(id)!))));
}

const comparisons = new Map<string, Comparison>();
async function comparisonOf(current: string, prior: string): Promise<Comparison> {
  const key = `${current}|${prior}`;
  if (!comparisons.has(key)) {
    const { compareFilings } = await loadEngine<CompareModule>('compare');
    comparisons.set(
      key,
      compareFilings(
        { lines: await linesOf(current), reportDate: filings.get(current)!.reportDate },
        { lines: await linesOf(prior), reportDate: filings.get(prior)!.reportDate },
      ),
    );
  }
  return comparisons.get(key)!;
}

function findParagraph(s: SectionComparison, e: ExpectedParagraph): DisplayParagraph[] {
  return s.paragraphs.filter(
    (p) => (!e.newStartsWith || p.newText?.startsWith(e.newStartsWith)) && (!e.oldStartsWith || p.oldText?.startsWith(e.oldStartsWith)),
  );
}

const show = (p: DisplayParagraph) =>
  `${p.kind}${p.moved ? ' moved' : ''}${p.minorEdits ? ' minor-edits' : ''} sim=${p.similarity} old="${(p.oldText ?? '').slice(0, 70)}" new="${(p.newText ?? '').slice(0, 70)}"`;

describe('Phase 3 acceptance', () => {
  before(async () => {
    await ensurePhase2Filings((m) => console.log(m));
  });

  for (const c of expected.cases) {
    test(`${c.current} vs ${c.prior}, Item ${c.item}: ${c.state}`, opts, async () => {
      const cmp = await comparisonOf(c.current, c.prior);
      assert.equal(cmp.kind, 'compared');
      const s = (cmp as Extract<Comparison, { kind: 'compared' }>).sections[c.item];
      const problems: string[] = [];
      if (s.state !== c.state) problems.push(`state ${s.state}, expected ${c.state}`);
      if (c.score === null && s.score !== null) problems.push(`score ${s.score}, expected none`);
      if (typeof c.score === 'number' && s.score !== c.score) problems.push(`score ${s.score}, expected ${c.score}`);
      if (c.score === 'above 0' && !(Number.isInteger(s.score) && s.score! > 0 && s.score! <= 100)) problems.push(`score ${s.score}, expected above 0`);
      if (c.score === 'any' && !(Number.isInteger(s.score) && s.score! >= 0 && s.score! <= 100)) problems.push(`score ${s.score}, expected a whole number 0-100`);
      if (c.scoreShown !== undefined) {
        const { scoreText } = await loadSource<PanelTextModule>('sidepanel/panel-text');
        const shown = s.score === null || s.similarity === null ? null : scoreText(s.score, s.similarity);
        if (!shown?.startsWith(`Change score: ${c.scoreShown}.`)) problems.push(`score shown as ${JSON.stringify(shown)}, expected "Change score: ${c.scoreShown}."`);
      }
      for (const [k, v] of Object.entries(c.counts ?? {})) {
        if (s.counts?.[k as keyof ParagraphCounts] !== v) problems.push(`${k}: ${s.counts?.[k as keyof ParagraphCounts]}, expected ${v}`);
      }
      for (const e of c.paragraphs ?? []) {
        const found = findParagraph(s, e);
        const name = `"${(e.newStartsWith ?? e.oldStartsWith)!.slice(0, 50)}"`;
        if (found.length !== 1) {
          problems.push(`${name}: ${found.length} paragraphs match, expected 1${found.map((p) => `\n      ${show(p)}`).join('')}`);
          continue;
        }
        const p = found[0]!;
        if (p.kind !== e.label) problems.push(`${name}: ${show(p)}; expected ${e.label} (${e.why})`);
        if (e.moved !== undefined && p.moved !== e.moved) problems.push(`${name}: moved=${p.moved}, expected ${e.moved}`);
        if (e.minorEdits !== undefined && p.minorEdits !== e.minorEdits) problems.push(`${name}: minorEdits=${p.minorEdits}, expected ${e.minorEdits}`);
      }
      console.log(`${c.current} vs ${c.prior} Item ${c.item}: ${s.state}, score ${s.score}, counts ${JSON.stringify(s.counts)}`);
      assert.deepEqual(problems, [], 'results differ from the expectations written before the matcher existed');
    });
  }

  test('timing on the largest pairs (reported, not pass/fail)', opts, async () => {
    const { decodeFiling } = await loadEngine<DecodeModule>('decode');
    const { extractLines } = await loadEngine<TextLinesModule>('text-lines');
    const { compareFilings } = await loadEngine<CompareModule>('compare');
    for (const t of expected.timing) {
      const t0 = performance.now();
      const cur = filings.get(t.current)!;
      const pri = filings.get(t.prior)!;
      const curLines = extractLines(decodeFiling(readFileSync(cachedPath(cur))));
      const priLines = extractLines(decodeFiling(readFileSync(cachedPath(pri))));
      const t1 = performance.now();
      const cmp = compareFilings({ lines: curLines, reportDate: cur.reportDate }, { lines: priLines, reportDate: pri.reportDate });
      const t2 = performance.now();
      assert.equal(cmp.kind, 'compared');
      const sections = (cmp as Extract<Comparison, { kind: 'compared' }>).sections;
      const detail = t.items
        .map((i) => `${i}: ${sections[i].state} score ${sections[i].score} (${sections[i].paragraphs.length} paragraphs shown)`)
        .join('; ');
      console.log(`${t.name}: read both filings ${(t1 - t0).toFixed(0)} ms, compare ${(t2 - t1).toFixed(0)} ms, total ${(t2 - t0).toFixed(0)} ms. ${detail}`);
    }
  });
});
