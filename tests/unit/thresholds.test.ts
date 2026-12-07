/**
 * The fixed thresholds (PLAN.md Exact definitions: Unchanged, Reworded, Added or deleted, Paragraph).
 * They live in one place, extension/src/engine/thresholds.ts. This test fails if any value changes:
 * changing a threshold is a decision for Nikhil, never a way to make a test pass.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, until, type ParagraphMatchModule, type ThresholdsModule } from '../support/engine.ts';

const ENGINE_DIR = join(import.meta.dirname, '..', '..', 'extension', 'src', 'engine');

describe('thresholds', () => {
  test('values are exactly the approved ones', until('thresholds'), async () => {
    const t = await loadEngine<ThresholdsModule>('thresholds');
    assert.equal(t.UNCHANGED_MIN_SIMILARITY, 0.95);
    assert.equal(t.MATCH_MIN_SIMILARITY, 0.5);
    assert.equal(t.MIN_PARAGRAPH_CHARS, 40);
    assert.equal(t.SIMILARITY_DECIMALS, 6);
    assert.equal(t.MIN_SENTENCE_TOKENS, 8);
  });

  test('no other engine file writes the threshold numbers', until('thresholds'), () => {
    const offenders: string[] = [];
    for (const f of readdirSync(ENGINE_DIR)) {
      if (!f.endsWith('.ts') || f === 'thresholds.ts') continue;
      const src = readFileSync(join(ENGINE_DIR, f), 'utf8');
      if (/(?<![\d.])0?\.95(?!\d)|(?<![\d.])0?\.50?(?!\d)/.test(src)) offenders.push(f);
    }
    assert.deepEqual(offenders, [], 'thresholds must come from thresholds.ts');
  });

  describe('labels at the boundaries', () => {
    const cases: [number, string | null][] = [
      [1, 'unchanged'],
      [0.95, 'unchanged'],
      [0.949999, 'reworded'],
      [0.5, 'reworded'],
      [0.499999, null],
      [0, null],
    ];
    for (const [sim, want] of cases) {
      test(`${sim} -> ${want ?? 'no match'}`, until('thresholds', 'paragraph-match'), async () => {
        const { pairLabel } = await loadEngine<ParagraphMatchModule>('paragraph-match');
        assert.equal(pairLabel(sim), want);
      });
    }
  });
});
