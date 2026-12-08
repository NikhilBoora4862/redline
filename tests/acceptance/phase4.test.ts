/**
 * Phase 4 acceptance test (npm run test:phase4). PLAN.md: "Everything works with AI turned off; every AI sentence
 * links to its source paragraph." Uses the cached test filings (.cache/filings, downloaded by npm run fetch-filings).
 *
 * 1. The 60 labelled paragraphs are real added paragraphs: each one's text is what the engine shows at that place.
 *    (Runs now: it checks the fixture against the Phase 3 engine.)
 * 2. With AI off, the engine's results for all 14 same-company pairs are exactly Phase 3's
 *    (tests/fixtures/phase4/phase3-baseline.json) once the topics and inNewSection fields are removed. Every added
 *    paragraph and every paragraph of a New section, and no other, has a topics list and the inNewSection mark.
 * 3. With a fake built-in AI, explaining every added paragraph of Apple's FY2024 Risk Factors gives sentences that
 *    each link to a paragraph that exists in that section, and each paragraph's explanation links to that paragraph.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryCache } from '../../extension/src/background/cache.ts';
import { cachedPath, ensurePhase2Filings, loadPhase2Filings } from '../support/phase2-filings.ts';
import {
  loadEngine,
  loadSource,
  until,
  untilSource,
  type CompareModule,
  type Comparison,
  type DecodeModule,
  type ItemId,
  type TextLinesModule,
} from '../support/engine.ts';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'phase4');
const baseline = JSON.parse(readFileSync(join(FIXTURES, 'phase3-baseline.json'), 'utf8')) as { pairs: { current: string; prior: string; sha256: string }[] };
const labels = JSON.parse(readFileSync(join(FIXTURES, 'topic-labels.json'), 'utf8')) as {
  cases: { id: string; current: string; prior: string; item: ItemId; index: number; text: string }[];
};
const filings = new Map(loadPhase2Filings().map((f) => [f.id, f]));
const engineOpts = until('decode', 'text-lines', 'sections', 'compare');

const comparisons = new Map<string, Comparison>();
async function comparisonOf(current: string, prior: string): Promise<Comparison> {
  const key = `${current}|${prior}`;
  if (!comparisons.has(key)) {
    const { decodeFiling } = await loadEngine<DecodeModule>('decode');
    const { extractLines } = await loadEngine<TextLinesModule>('text-lines');
    const { compareFilings } = await loadEngine<CompareModule>('compare');
    const lines = (id: string) => extractLines(decodeFiling(readFileSync(cachedPath(filings.get(id)!))));
    comparisons.set(key, compareFilings({ lines: lines(current), reportDate: filings.get(current)!.reportDate }, { lines: lines(prior), reportDate: filings.get(prior)!.reportDate }));
  }
  return comparisons.get(key)!;
}

describe('Phase 4 acceptance', { timeout: 30 * 60_000 }, () => {
  test('test filings are cached', async () => {
    await ensurePhase2Filings((m) => console.log(m));
  });

  test('the 60 labelled paragraphs are real added paragraphs, with the text the engine shows', engineOpts, async () => {
    for (const c of labels.cases) {
      const cmp = await comparisonOf(c.current, c.prior);
      assert.equal(cmp.kind, 'compared', c.id);
      if (cmp.kind !== 'compared') continue;
      const p = cmp.sections[c.item].paragraphs[c.index];
      assert.ok(p, `${c.id}: no paragraph at ${c.item} #${c.index}`);
      assert.equal(p.kind, 'added', c.id);
      assert.equal(p.newText, c.text, c.id);
    }
  });

  test('AI off: all 14 pairs give exactly the Phase 3 results once topics and inNewSection are removed', until('topics', 'decode', 'text-lines', 'sections', 'compare'), async () => {
    assert.equal(baseline.pairs.length, 14);
    for (const b of baseline.pairs) {
      const cmp = await comparisonOf(b.current, b.prior);
      if (cmp.kind === 'compared') {
        for (const s of Object.values(cmp.sections)) {
          for (const p of s.paragraphs) {
            if (p.kind === 'added' || p.kind === 'new') {
              assert.ok(Array.isArray(p.topics), `${b.current} ${s.item}: a ${p.kind} paragraph has no topics list`);
              assert.equal(p.inNewSection, p.kind === 'new', `${b.current} ${s.item}: inNewSection on a ${p.kind} paragraph`);
            } else {
              assert.equal('topics' in p, false, `${b.current} ${s.item}: a ${p.kind} paragraph has topics`);
              assert.equal('inNewSection' in p, false, `${b.current} ${s.item}: a ${p.kind} paragraph has inNewSection`);
            }
          }
        }
      }
      const stripped = JSON.stringify(cmp, (k, v) => (k === 'topics' || k === 'inNewSection' ? undefined : v));
      assert.equal(createHash('sha256').update(stripped).digest('hex'), b.sha256, `${b.current} vs ${b.prior}: results differ from Phase 3`);
    }
  });

  test('fake AI: every sentence links to an existing paragraph of its section (Apple FY2024 Risk Factors)', { ...until('compare'), ...untilSource('sidepanel/ai') }, async () => {
    interface Ai {
      paragraphId(item: ItemId, index: number): string;
      explainParagraphs(lm: unknown, ps: { id: string; text: string }[], deps: { cache: MemoryCache }): Promise<
        ({ paragraphId: string; ok: true; sentences: { text: string; paragraphId: string }[] } | { paragraphId: string; ok: false })[] | null
      >;
    }
    const ai = await loadSource<Ai>('sidepanel/ai');
    const cmp = await comparisonOf('AAPL-2024-09-28', 'AAPL-2023-09-30');
    assert.equal(cmp.kind, 'compared');
    if (cmp.kind !== 'compared') return;
    const s = cmp.sections['1A'];
    const ids = new Set(s.paragraphs.map((_, i) => ai.paragraphId('1A', i)));
    const added = s.paragraphs.flatMap((p, i) => (p.kind === 'added' ? [{ id: ai.paragraphId('1A', i), text: p.newText! }] : []));
    assert.ok(added.length > 0);
    const fake = {
      availability: async () => 'available',
      create: async () => {
        const session = { prompt: async () => JSON.stringify({ sentences: ['The company describes a new risk.', 'It explains how the risk could affect results.'] }), clone: async () => session, destroy() {} };
        return session;
      },
    };
    const r = await ai.explainParagraphs(fake, added, { cache: new MemoryCache() });
    assert.ok(r);
    assert.deepEqual(r.map((e) => e.paragraphId), added.map((a) => a.id));
    for (const e of r) {
      if (!e.ok) continue;
      for (const sentence of e.sentences) {
        assert.equal(sentence.paragraphId, e.paragraphId);
        assert.ok(ids.has(sentence.paragraphId), `links to a paragraph that exists: ${sentence.paragraphId}`);
      }
    }
    assert.ok(r.some((e) => e.ok), 'at least one paragraph was explained');
  });
});
