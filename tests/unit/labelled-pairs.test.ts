/**
 * The hand-labelled paragraph pairs (tests/fixtures/phase3/labelled-pairs.json) against the fixed thresholds.
 * Labels were written by reading the text, before the matcher existed. If a label disagrees, the rule is to stop
 * and show Nikhil the case: never change a label or a threshold to make this pass.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, until, type NormalizeModule, type ParagraphMatchModule, type SimilarityModule } from '../support/engine.ts';

interface LabelledPair {
  id: string;
  kind: 'real' | 'made-up';
  expected: 'unchanged' | 'reworded' | 'no-match';
  why: string;
  old: { source: string; text: string };
  new: { source: string; text: string };
}
const { pairs } = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'phase3', 'labelled-pairs.json'), 'utf8')) as {
  pairs: LabelledPair[];
};

describe('hand-labelled paragraph pairs', () => {
  test('the set has about 20 pairs, with every label and the adversarial cases', () => {
    assert.ok(pairs.length >= 20, `${pairs.length} pairs`);
    for (const label of ['unchanged', 'reworded', 'no-match']) assert.ok(pairs.some((p) => p.expected === label), label);
    assert.ok(pairs.some((p) => /year-only/i.test(p.why)), 'a year-only change');
    assert.ok(pairs.some((p) => /reordered/i.test(p.why)), 'a reordered paragraph');
    assert.ok(pairs.some((p) => /boilerplate/i.test(p.why)), 'boilerplate-heavy text');
    assert.ok(pairs.some((p) => /unrelated legal/i.test(p.why)), 'two unrelated legal paragraphs');
    assert.ok(pairs.filter((p) => p.kind === 'real').length >= 15, 'mostly real filing text');
  });

  test('R10 (negation flip) is labelled reworded', () => {
    assert.equal(pairs.find((p) => p.id === 'R10')?.expected, 'reworded');
  });

  for (const p of pairs) {
    test(`${p.id}: ${p.expected} (${p.old.source} -> ${p.new.source})`, until('normalize', 'similarity', 'paragraph-match', 'thresholds'), async () => {
      const { normalizeTokens } = await loadEngine<NormalizeModule>('normalize');
      const { similarity } = await loadEngine<SimilarityModule>('similarity');
      const { pairLabel } = await loadEngine<ParagraphMatchModule>('paragraph-match');
      const s = similarity(normalizeTokens(p.old.text), normalizeTokens(p.new.text));
      const got = pairLabel(s) ?? 'no-match';
      assert.equal(got, p.expected, `${p.id}: similarity ${s} gives ${got}, labelled ${p.expected}. ${p.why}`);
    });
  }
});
