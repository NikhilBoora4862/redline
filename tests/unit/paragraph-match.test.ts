/**
 * matchParagraphs: PLAN.md "Paragraph match", "Unchanged", "Reworded", "Added or deleted" and "Moved".
 * Pairs are chosen greedily from the highest similarity down (ties: this year's position, then last year's),
 * only at 0.50 or higher. A matched paragraph is moved when it is outside the longest run of matches that keeps
 * the same order in both years (ties keep the earliest of this year's paragraphs).
 * Made-up paragraphs; their similarities were checked to fall clearly inside the intended band.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadEngine,
  until,
  type MatchOutcome,
  type NormalizeModule,
  type ParagraphMatchModule,
  type SimilarityModule,
} from '../support/engine.ts';

const opts = until('paragraph-match', 'similarity', 'normalize', 'thresholds', 'sentences');

const T = {
  supply: 'Our suppliers in Asia manufacture most components for our phones and laptops.',
  supplyMore: 'Our suppliers in Asia and India manufacture many components for our phones, tablets and laptops.', // 0.82 to supply
  supplyClose: 'Our suppliers in Asia manufacture most components for our phones, laptops and watches.', // 0.93 to supply
  tariff: 'New tariffs on imported steel could raise the cost of building data centers.',
  cyber: 'Hackers frequently attempt to breach our networks and steal customer records.',
  rates: 'Higher interest rates could increase our borrowing costs and reduce consumer demand.', // 0.1 to tariff
  dividend2023: 'In fiscal 2023 the board approved a dividend of $0.24 per share.',
  dividend2024: 'In fiscal 2024 the board approved a dividend of $0.25 per share.',
  china2023: 'Greater China net sales decreased 2% during 2023 because of lower iPhone sales and a weaker renminbi.',
  china2024: 'Greater China net sales decreased 5% during 2024 because of lower iPhone sales and a weaker renminbi.',
  japan2023: 'Japan net sales decreased 7% during 2023 because of lower iPhone sales and a weaker yen.', // 0.84 to china
  japan2024: 'Japan net sales decreased 3% during 2024 because of lower iPhone sales and a weaker yen.',
};

async function run(oldTexts: string[], newTexts: string[]): Promise<MatchOutcome> {
  const { normalizeTokens } = await loadEngine<NormalizeModule>('normalize');
  const { matchParagraphs } = await loadEngine<ParagraphMatchModule>('paragraph-match');
  const p = (t: string) => ({ tokens: normalizeTokens(t) });
  return matchParagraphs(oldTexts.map(p), newTexts.map(p));
}

/** [oldIndex, newIndex, label, moved] for each pair, sorted by newIndex. */
const shape = (r: MatchOutcome) => r.pairs.map((p) => [p.oldIndex, p.newIndex, p.label, p.moved] as const);

describe('matchParagraphs', () => {
  test('identical paragraph -> unchanged, identical after normalization', opts, async () => {
    const r = await run([T.supply], [T.supply]);
    assert.deepEqual(shape(r), [[0, 0, 'unchanged', false]]);
    assert.equal(r.pairs[0]!.similarity, 1);
    assert.equal(r.pairs[0]!.sameNormalized, true);
  });

  test('only numbers changed -> unchanged, identical after normalization', opts, async () => {
    const r = await run([T.dividend2023], [T.dividend2024]);
    assert.deepEqual(shape(r), [[0, 0, 'unchanged', false]]);
    assert.equal(r.pairs[0]!.sameNormalized, true);
  });

  test('a few words changed -> reworded', opts, async () => {
    const r = await run([T.supply], [T.supplyMore]);
    assert.deepEqual(shape(r), [[0, 0, 'reworded', false]]);
    assert.equal(r.pairs[0]!.sameNormalized, false);
    assert.ok(r.pairs[0]!.similarity >= 0.5 && r.pairs[0]!.similarity < 0.95);
  });

  test('new paragraph -> added; dropped paragraph -> deleted', opts, async () => {
    const r = await run([T.supply, T.tariff], [T.supply, T.cyber]);
    assert.deepEqual(shape(r), [[0, 0, 'unchanged', false]]);
    assert.deepEqual(r.added, [1]);
    assert.deepEqual(r.deleted, [1]);
  });

  test('below 0.50 is no match, even when it is the best available', opts, async () => {
    const r = await run([T.tariff], [T.rates]);
    assert.deepEqual(r.pairs, []);
    assert.deepEqual(r.added, [0]);
    assert.deepEqual(r.deleted, [0]);
  });

  test('greedy: the best pair wins even when it comes later in this year', opts, async () => {
    const r = await run([T.supply], [T.supplyMore, T.supplyClose]);
    assert.deepEqual(shape(r), [[0, 1, 'reworded', false]]);
    assert.deepEqual(r.added, [0]);
  });

  test('greedy: the best pair wins even when it comes later in last year', opts, async () => {
    const r = await run([T.supplyMore, T.supplyClose], [T.supply]);
    assert.deepEqual(shape(r), [[1, 0, 'reworded', false]]);
    assert.deepEqual(r.deleted, [0]);
  });

  test('boilerplate template: each region pairs with itself, not with the other region', opts, async () => {
    const r = await run([T.china2023, T.japan2023], [T.china2024, T.japan2024]);
    assert.deepEqual(shape(r), [
      [0, 0, 'unchanged', false],
      [1, 1, 'unchanged', false],
    ]);
  });

  test('two paragraphs swapped: one is moved (the later one in this year)', opts, async () => {
    // Last year's order mapped to this year's positions is [1, 0]. Both runs have length 1; the run that keeps
    // this year's earliest paragraph (position 0, cyber) wins, so supply (this year's position 1) is moved.
    const r = await run([T.supply, T.cyber], [T.cyber, T.supply]);
    assert.deepEqual(shape(r), [
      [1, 0, 'unchanged', false],
      [0, 1, 'unchanged', true],
    ]);
  });

  test('one paragraph moved from first to last', opts, async () => {
    const r = await run([T.supply, T.cyber, T.tariff], [T.cyber, T.tariff, T.supply]);
    assert.deepEqual(shape(r), [
      [1, 0, 'unchanged', false],
      [2, 1, 'unchanged', false],
      [0, 2, 'unchanged', true],
    ]);
  });

  test('a reworded paragraph can also be moved', opts, async () => {
    const r = await run([T.supply, T.cyber, T.tariff], [T.cyber, T.tariff, T.supplyMore]);
    assert.deepEqual(shape(r), [
      [1, 0, 'unchanged', false],
      [2, 1, 'unchanged', false],
      [0, 2, 'reworded', true],
    ]);
  });

  test('added and deleted paragraphs do not make others moved', opts, async () => {
    const r = await run([T.supply, T.tariff, T.cyber], [T.rates, T.supply, T.cyber]);
    assert.deepEqual(shape(r), [
      [0, 1, 'unchanged', false],
      [2, 2, 'unchanged', false],
    ]);
    assert.deepEqual(r.added, [0]);
    assert.deepEqual(r.deleted, [1]);
  });

  test('duplicate identical paragraphs pair in order', opts, async () => {
    const r = await run([T.supply, T.supply], [T.supply, T.supply]);
    assert.deepEqual(shape(r), [
      [0, 0, 'unchanged', false],
      [1, 1, 'unchanged', false],
    ]);
  });

  test('ties: the earliest paragraph of this year wins, then the earliest of last year', opts, async () => {
    const r1 = await run([T.supply], [T.supply, T.supply]);
    assert.deepEqual(shape(r1), [[0, 0, 'unchanged', false]]);
    assert.deepEqual(r1.added, [1]);
    const r2 = await run([T.supply, T.supply], [T.supply]);
    assert.deepEqual(shape(r2), [[0, 0, 'unchanged', false]]);
    assert.deepEqual(r2.deleted, [1]);
  });

  test('last year empty: everything added', opts, async () => {
    const r = await run([], [T.supply, T.cyber]);
    assert.deepEqual(r, { pairs: [], added: [0, 1], deleted: [] });
  });

  test('this year empty: everything deleted', opts, async () => {
    const r = await run([T.supply, T.cyber], []);
    assert.deepEqual(r, { pairs: [], added: [], deleted: [0, 1] });
  });

  test('paragraphs with no tokens left after stop words: identical pair, different pair', opts, async () => {
    const r = await run(['It is what it is.', 'It is what it is.'], ['It is what it is.', 'It was what it was.']);
    assert.deepEqual(shape(r), [[0, 0, 'unchanged', false]]);
    assert.deepEqual(r.added, [1]);
    assert.deepEqual(r.deleted, [1]);
  });

  test('same result as comparing every pair (random sections)', opts, async () => {
    const { similarity } = await loadEngine<SimilarityModule>('similarity');
    const { matchParagraphs, pairLabel } = await loadEngine<ParagraphMatchModule>('paragraph-match');
    const vocab = 'tariff supply chain cyber attack rates demand margin litigation patent tax currency inflation labor climate energy data privacy cloud chip retail lease debt dividend audit growth risk market'.split(' ');
    let seed = 12345;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const para = () => Array.from({ length: 3 + Math.floor(rand() * 10) }, () => vocab[Math.floor(rand() * vocab.length)]!);
    for (let round = 0; round < 20; round++) {
      const oldP = Array.from({ length: 30 + Math.floor(rand() * 30) }, para);
      const newP = oldP.map((p) => {
        const x = rand();
        if (x < 0.4) return [...p]; // unchanged
        if (x < 0.7) return p.map((w) => (rand() < 0.25 ? vocab[Math.floor(rand() * vocab.length)]! : w)); // edited
        return para(); // replaced
      });
      newP.sort(() => (rand() < 0.1 ? -1 : 0)); // a little reordering
      // Brute force: every pair, sorted by similarity then this year's then last year's position.
      const all: { o: number; n: number; s: number }[] = [];
      oldP.forEach((o, i) => newP.forEach((n, j) => all.push({ o: i, n: j, s: similarity(o, n) })));
      all.sort((a, b) => b.s - a.s || a.n - b.n || a.o - b.o);
      const usedO = new Set<number>();
      const usedN = new Set<number>();
      const want: [number, number][] = [];
      for (const c of all) {
        if (pairLabel(c.s) === null) break;
        if (usedO.has(c.o) || usedN.has(c.n)) continue;
        usedO.add(c.o);
        usedN.add(c.n);
        want.push([c.o, c.n]);
      }
      want.sort((a, b) => a[1] - b[1]);
      const got = matchParagraphs(oldP.map((tokens) => ({ tokens })), newP.map((tokens) => ({ tokens })));
      assert.deepEqual(got.pairs.map((p) => [p.oldIndex, p.newIndex]), want, `round ${round}`);
    }
  });

  describe('Sentence rule (paragraphs with text)', () => {
    const BASE =
      'The Company relies on outsourcing partners in Asia to manufacture most of its products, and those partners operate in 3 countries. ' +
      'Changes to the supply chain take considerable time and involve significant risks and uncertainties for the Company and its suppliers. ' +
      'The Company has also outsourced much of its transportation and logistics management to third parties around the world. ' +
      'While these arrangements can lower operating costs, they also reduce the direct control the Company has over production and distribution. ' +
      'Such diminished control could adversely affect the quality or quantity of products manufactured or services provided to customers. ' +
      'Partners must follow the supplier code of conduct, and violations occur from time to time despite regular audits and training. ' +
      'Component shortages have in the past delayed product launches and increased the prices the Company paid for parts and materials. ' +
      'The Company remains responsible to consumers for warranty service when products manufactured by partners turn out to be defective.';
    const ADDED = ' New export controls on advanced chips could restrict where the Company is able to sell certain products.';
    const runText = async (oldTexts: string[], newTexts: string[]) => {
      const { normalizeTokens } = await loadEngine<NormalizeModule>('normalize');
      const { matchParagraphs } = await loadEngine<ParagraphMatchModule>('paragraph-match');
      const p = (text: string) => ({ text, tokens: normalizeTokens(text) });
      return matchParagraphs(oldTexts.map(p), newTexts.map(p));
    };

    test('a long paragraph with one added sentence: similarity >= 0.95 but reworded', opts, async () => {
      const r = await runText([BASE], [BASE + ADDED]);
      assert.equal(r.pairs.length, 1);
      assert.ok(r.pairs[0]!.similarity >= 0.95, `similarity ${r.pairs[0]!.similarity}`);
      assert.equal(r.pairs[0]!.label, 'reworded');
    });

    test('the same pair given as tokens only keeps its similarity label', opts, async () => {
      const r = await run([BASE], [BASE + ADDED]);
      assert.equal(r.pairs[0]!.label, 'unchanged');
    });

    test('identical after normalization stays unchanged', opts, async () => {
      const r = await runText([BASE], [BASE.replace('in 3 countries', 'in 4 countries')]);
      assert.equal(r.pairs[0]!.sameNormalized, true);
      assert.equal(r.pairs[0]!.label, 'unchanged');
    });

    test('the rule changes labels only, never which paragraphs pair', opts, async () => {
      const a = await runText([BASE, T.cyber], [T.cyber, BASE + ADDED]);
      const b = await run([BASE, T.cyber], [T.cyber, BASE + ADDED]);
      assert.deepEqual(a.pairs.map((p) => [p.oldIndex, p.newIndex, p.similarity, p.moved]), b.pairs.map((p) => [p.oldIndex, p.newIndex, p.similarity, p.moved]));
    });
  });
});
