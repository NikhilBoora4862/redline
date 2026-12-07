/**
 * The hand-labelled paragraph pairs (tests/fixtures/phase3/labelled-pairs.json) against the fixed thresholds.
 * Labels were written by reading the text, before the matcher existed. If a label disagrees, the rule is to stop
 * and show Nikhil the case: never change a label or a threshold to make this pass.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, until, type ParagraphMatchModule } from '../support/engine.ts';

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

  // Known limits: the label stays the meaning label, and the test asserts what the matcher does today and why.
  const KNOWN_LIMITS: Record<string, { matcher: 'unchanged' | 'reworded' | 'no-match'; why: string }> = {
    N4: {
      matcher: 'reworded',
      why:
        'Paragraphs written from a shared template (per-region sales) share most of their words, so their similarity is ' +
        'above 0.50. In a section each region pairs with its own counterpart first; a sibling can be paired only when the ' +
        'true counterpart is missing. README.md Known limitations. Decision by Nikhil, 2026-12-07: keep the label and both thresholds.',
    },
  };
  const opts = until('normalize', 'similarity', 'sentences', 'paragraph-match', 'thresholds');

  test('the known limits are only N4, and it keeps its meaning label', () => {
    assert.deepEqual(Object.keys(KNOWN_LIMITS), ['N4']);
    assert.equal(pairs.find((p) => p.id === 'N4')?.expected, 'no-match');
  });

  for (const p of pairs) {
    const limit = KNOWN_LIMITS[p.id];
    const name = limit
      ? `${p.id}: labelled ${p.expected}; known limit, the matcher gives ${limit.matcher} (${p.old.source} -> ${p.new.source})`
      : `${p.id}: ${p.expected} (${p.old.source} -> ${p.new.source})`;
    test(name, opts, async () => {
      const { labelParagraphPair } = await loadEngine<ParagraphMatchModule>('paragraph-match');
      const { similarity, label } = labelParagraphPair(p.old.text, p.new.text);
      const got = label ?? 'no-match';
      if (limit) assert.equal(got, limit.matcher, `${p.id}: similarity ${similarity}. ${limit.why}`);
      else assert.equal(got, p.expected, `${p.id}: similarity ${similarity} gives ${got}, labelled ${p.expected}. ${p.why}`);
    });
  }

  test('R8 and R9 are reworded by the Sentence rule, not by their paragraph similarity', opts, async () => {
    const { labelParagraphPair, pairLabel } = await loadEngine<ParagraphMatchModule>('paragraph-match');
    for (const id of ['R8', 'R9']) {
      const p = pairs.find((x) => x.id === id)!;
      const r = labelParagraphPair(p.old.text, p.new.text);
      assert.equal(pairLabel(r.similarity), 'unchanged', `${id}: paragraph similarity ${r.similarity} alone reads unchanged`);
      assert.equal(r.label, 'reworded');
    }
  });

  test('U5 (comma added), U6 (clause swapped), U7 (sentences reordered) and U8 stay unchanged', opts, async () => {
    const { labelParagraphPair } = await loadEngine<ParagraphMatchModule>('paragraph-match');
    for (const id of ['U5', 'U6', 'U7', 'U8']) {
      const p = pairs.find((x) => x.id === id)!;
      assert.equal(labelParagraphPair(p.old.text, p.new.text).label, 'unchanged', id);
    }
  });
});
