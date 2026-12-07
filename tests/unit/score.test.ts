/**
 * Section change score: PLAN.md "Section change score". 100 x (1 - similarity), computed from the 6-decimal
 * similarity in whole millionths and rounded half up (12.5 -> 13), with the five dated worked examples.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, until, type NormalizeModule, type ScoreModule, type SimilarityModule } from '../support/engine.ts';

describe('changeScore', () => {
  const opts = until('score');
  const cases: [number, number][] = [
    [1, 0],
    [0, 100],
    [0.8, 20],
    [0.875, 13], // 12.5 rounds up; Python's round() would give 12
    [0.885, 12], // 11.5 rounds up
    [0.995, 1], // 0.5 rounds up
    [0.994999, 1], // 0.5001 -> 1
    [0.995001, 0], // 0.4999 -> 0
    [0.333333, 67],
    [0.005, 100], // 99.5 rounds up
  ];
  for (const [sim, want] of cases) {
    test(`similarity ${sim} -> ${want}`, opts, async () => {
      const { changeScore } = await loadEngine<ScoreModule>('score');
      assert.equal(changeScore(sim), want);
    });
  }
});

describe('PLAN.md worked examples, from text to score', () => {
  const opts = until('score', 'similarity', 'normalize');
  const examples: [string, string, string, number][] = [
    ['1. the same text', 'Our business depends on a few suppliers.', 'Our business depends on a few suppliers.', 0],
    ['2. no shared tokens', 'supply risk', 'tariff exposure', 100],
    ['3. term frequencies', 'risk risk supply', 'risk supply supply', 20],
    ['4. rounds half up', 'alpha bravo charlie delta echo foxtrot golf hotel', 'alpha bravo charlie delta echo foxtrot golf india', 13],
    ['5. numbers and dates normalized', 'Revenue grew 5% to $383 billion in 2023.', 'Revenue grew 7% to $391 billion in 2024.', 0],
  ];
  for (const [name, a, b, want] of examples) {
    test(`${name} -> ${want}`, opts, async () => {
      const { normalizeTokens } = await loadEngine<NormalizeModule>('normalize');
      const { similarity } = await loadEngine<SimilarityModule>('similarity');
      const { changeScore } = await loadEngine<ScoreModule>('score');
      assert.equal(changeScore(similarity(normalizeTokens(a), normalizeTokens(b))), want);
    });
  }
});
