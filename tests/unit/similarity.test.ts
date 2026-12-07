/**
 * similarity: PLAN.md "Similarity". In order: 1 if the normalized token sequences are identical (stop words
 * included), decided before any cosine; 0 if either has no tokens left after stop words are removed; otherwise the
 * cosine of the term-frequency vectors without stop words. Rounded to 6 decimal places.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, until, type NormalizeModule, type SimilarityModule } from '../support/engine.ts';

const opts = until('similarity', 'normalize');
async function sim(a: string, b: string): Promise<number> {
  const { normalizeTokens } = await loadEngine<NormalizeModule>('normalize');
  const { similarity } = await loadEngine<SimilarityModule>('similarity');
  return similarity(normalizeTokens(a), normalizeTokens(b));
}

describe('similarity', () => {
  test('identical text -> 1', opts, async () => assert.equal(await sim('Supply chains are fragile.', 'Supply chains are fragile.'), 1));

  test('identical after normalization (only a year changed) -> 1', opts, async () => {
    assert.equal(await sim('As of 2024, the system was certified.', 'As of 2025, the system was certified.'), 1);
  });

  describe('a text with no tokens left after stop words are removed', () => {
    test('identical to the other text -> 1 (identity comes first)', opts, async () => {
      assert.equal(await sim('It is what it is.', 'It is what it is.'), 1);
    });
    test('different from the other text -> 0', opts, async () => {
      assert.equal(await sim('It is what it is.', 'It was what it was.'), 0);
    });
    test('against a normal paragraph -> 0', opts, async () => {
      assert.equal(await sim('It is what it is.', 'Tariffs raise the cost of imported steel.'), 0);
    });
    test('two empty texts are identical -> 1', opts, async () => assert.equal(await sim('', ''), 1));
    test('empty against a normal paragraph -> 0', opts, async () => assert.equal(await sim('', 'Tariffs raise costs.'), 0));
  });

  test('worked example 3: "risk risk supply" vs "risk supply supply" -> 0.8', opts, async () => {
    assert.equal(await sim('risk risk supply', 'risk supply supply'), 0.8);
  });

  test('worked example 4: 7 of 8 words shared -> 0.875', opts, async () => {
    assert.equal(
      await sim('alpha bravo charlie delta echo foxtrot golf hotel', 'alpha bravo charlie delta echo foxtrot golf india'),
      0.875,
    );
  });

  test('no shared tokens -> 0', opts, async () => assert.equal(await sim('supply risk', 'tariff exposure'), 0));

  test('stop words do not count in the cosine', opts, async () => {
    assert.equal(await sim('the risk', 'a risk'), 1);
  });

  test('word order does not matter to the cosine', opts, async () => {
    assert.equal(await sim('tariffs raise costs', 'costs raise tariffs'), 1);
  });

  test('rounded to 6 decimal places: 1/sqrt(3) -> 0.57735', opts, async () => {
    assert.equal(await sim('alpha', 'alpha bravo charlie'), 0.57735);
  });

  test('symmetric', opts, async () => {
    const a = 'Our suppliers in Asia manufacture most components for our phones and laptops.';
    const b = 'Our suppliers in Asia and India manufacture many components for our phones, tablets and laptops.';
    assert.equal(await sim(a, b), await sim(b, a));
  });
});
