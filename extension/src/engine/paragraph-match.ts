/**
 * Paragraph matching (PLAN.md, Exact definitions: "Paragraph match", "Unchanged", "Reworded", "Added or deleted",
 * "Moved").
 *
 * Pairs are chosen greedily from the highest similarity down (ties: this year's position, then last year's), and
 * only at MATCH_MIN_SIMILARITY or higher. The result is the same as comparing every paragraph with every other one,
 * without doing that:
 *   1. Pairs with similarity 1 are found by hashing: identical token sequences, or term-frequency vectors that are
 *      multiples of each other (cosine exactly 1). They are taken first, in tie order. In real sections most
 *      paragraphs leave here.
 *   2. For the paragraphs left, an inverted index (word -> old paragraphs that contain it) builds every dot product
 *      that is not zero. Pairs with no word in common (similarity 0) are never visited.
 *   3. The pairs at MATCH_MIN_SIMILARITY or higher are sorted once and taken greedily.
 * (One theoretical difference: a pair whose cosine is just below 1 but rounds to 1.000000 is handled in step 2,
 * after the step 1 pairs, so it can lose a tie it would win against them in a full comparison.)
 */
import { normalizeTokens } from './normalize.ts';
import { hasUnmatchedSentence } from './sentences.ts';
import { cosine, roundSimilarity, sameTokens, similarity, termVector } from './similarity.ts';
import { MATCH_MIN_SIMILARITY, UNCHANGED_MIN_SIMILARITY } from './thresholds.ts';

export type PairLabel = 'unchanged' | 'reworded';

export interface MatchedPair {
  oldIndex: number;
  newIndex: number;
  similarity: number;
  label: PairLabel;
  /** Identical after normalization (similarity 1 before any cosine). */
  sameNormalized: boolean;
  /** Outside the longest run of matches kept in the same order in both years. */
  moved: boolean;
}

export interface MatchOutcome {
  pairs: MatchedPair[];
  added: number[];
  deleted: number[];
}

export function pairLabel(similarity: number): PairLabel | null {
  const s = roundSimilarity(similarity);
  if (s >= UNCHANGED_MIN_SIMILARITY) return 'unchanged';
  if (s >= MATCH_MIN_SIMILARITY) return 'reworded';
  return null;
}

/**
 * The label of one paragraph pair: similarity and thresholds, then the Sentence rule (PLAN.md): an unchanged pair
 * that is not identical after normalization is reworded when either version has a sentence of 8+ tokens with no
 * counterpart in the other.
 */
export function labelParagraphPair(oldText: string, newText: string): { similarity: number; label: PairLabel | null } {
  const a = normalizeTokens(oldText);
  const b = normalizeTokens(newText);
  const s = similarity(a, b);
  return { similarity: s, label: applySentenceRule(pairLabel(s), sameTokens(a, b), oldText, newText) };
}

function applySentenceRule(label: PairLabel | null, sameNormalized: boolean, oldText: string | undefined, newText: string | undefined): PairLabel | null {
  if (label !== 'unchanged' || sameNormalized || oldText === undefined || newText === undefined) return label;
  return hasUnmatchedSentence(oldText, newText) ? 'reworded' : 'unchanged';
}

interface Prepared {
  key: string;
  /** The term-frequency vector divided by the greatest common divisor of its counts: equal keys mean cosine 1. */
  directionKey: string;
  tf: Map<string, number>;
  norm2: number;
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

function prepare(tokens: readonly string[]): Prepared {
  const { tf, norm2 } = termVector(tokens);
  let g = 0;
  for (const c of tf.values()) g = gcd(g, c);
  const directionKey = tf.size ? [...tf].map(([t, c]) => `${t}:${c / g}`).sort().join(' ') : '';
  return { key: tokens.join(' '), directionKey, tf, norm2 };
}

interface Candidate {
  o: number;
  n: number;
  s: number;
  same: boolean;
}

const byTieOrder = (a: Candidate, b: Candidate) => b.s - a.s || a.n - b.n || a.o - b.o;

/** With text, the Sentence rule is applied to unchanged pairs; with tokens only, labels come from similarity alone. */
export function matchParagraphs(
  oldParagraphs: readonly { tokens: readonly string[]; text?: string }[],
  newParagraphs: readonly { tokens: readonly string[]; text?: string }[],
): MatchOutcome {
  const olds = oldParagraphs.map((p) => prepare(p.tokens));
  const news = newParagraphs.map((p) => prepare(p.tokens));
  const oldUsed = new Uint8Array(olds.length);
  const newUsed = new Uint8Array(news.length);
  const chosen: Candidate[] = [];

  const take = (cands: Candidate[]) => {
    cands.sort(byTieOrder);
    for (const c of cands) {
      if (oldUsed[c.o] || newUsed[c.n]) continue;
      oldUsed[c.o] = 1;
      newUsed[c.n] = 1;
      chosen.push(c);
    }
  };

  // 1. Similarity 1, found by hashing.
  const byKey = new Map<string, number[]>();
  const byDirection = new Map<string, number[]>();
  const add = (m: Map<string, number[]>, k: string, i: number) => {
    const list = m.get(k);
    if (list) list.push(i);
    else m.set(k, [i]);
  };
  olds.forEach((p, i) => {
    add(byKey, p.key, i);
    if (p.directionKey) add(byDirection, p.directionKey, i);
  });
  const ones: Candidate[] = [];
  news.forEach((p, j) => {
    const same = new Set(byKey.get(p.key) ?? []);
    for (const i of same) ones.push({ o: i, n: j, s: 1, same: true });
    for (const i of p.directionKey ? (byDirection.get(p.directionKey) ?? []) : []) if (!same.has(i)) ones.push({ o: i, n: j, s: 1, same: false });
  });
  take(ones);

  // 2. Every other pair with a word in common, through an inverted index over the unmatched old paragraphs.
  const postings = new Map<string, { i: number; c: number }[]>();
  olds.forEach((p, i) => {
    if (oldUsed[i]) return;
    for (const [t, c] of p.tf) {
      let list = postings.get(t);
      if (!list) postings.set(t, (list = []));
      list.push({ i, c });
    }
  });
  const dot = new Float64Array(olds.length);
  const touched: number[] = [];
  const rest: Candidate[] = [];
  news.forEach((p, j) => {
    if (newUsed[j]) return;
    for (const [t, c] of p.tf) {
      for (const post of postings.get(t) ?? []) {
        const before = dot[post.i]!;
        if (before === 0) touched.push(post.i);
        dot[post.i] = before + c * post.c;
      }
    }
    for (const i of touched) {
      const s = cosine(dot[i]!, olds[i]!.norm2, p.norm2);
      if (pairLabel(s) !== null) rest.push({ o: i, n: j, s, same: false });
      dot[i] = 0;
    }
    touched.length = 0;
  });
  // 3. Greedy, from the highest similarity down.
  take(rest);

  const moved = movedSet(chosen);
  const pairs: MatchedPair[] = chosen
    .map((c) => ({
      oldIndex: c.o,
      newIndex: c.n,
      similarity: c.s,
      label: applySentenceRule(pairLabel(c.s), c.same, oldParagraphs[c.o]!.text, newParagraphs[c.n]!.text)!,
      sameNormalized: c.same,
      moved: moved.has(c.n),
    }))
    .sort((a, b) => a.newIndex - b.newIndex);
  return {
    pairs,
    added: news.map((_, j) => j).filter((j) => !newUsed[j]),
    deleted: olds.map((_, i) => i).filter((i) => !oldUsed[i]),
  };
}

/**
 * PLAN.md "Moved": the longest increasing subsequence of this year's positions, taken in last year's order.
 * Among several longest ones, the one whose this-year positions are smallest, compared in order. Returns the
 * this-year positions of the moved pairs.
 */
function movedSet(chosen: readonly Candidate[]): Set<number> {
  const seq = [...chosen].sort((a, b) => a.o - b.o).map((c) => c.n);
  const n = seq.length;
  // longestFrom[i]: length of the longest increasing run that starts at seq[i].
  const longestFrom = new Array<number>(n).fill(1);
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) if (seq[k]! > seq[i]! && longestFrom[k]! + 1 > longestFrom[i]!) longestFrom[i] = longestFrom[k]! + 1;
  }
  const keep = new Set<number>();
  let need = Math.max(0, ...longestFrom);
  let from = 0;
  let last = -1;
  while (need > 0) {
    let best = -1;
    for (let k = from; k < n; k++) {
      if (seq[k]! > last && longestFrom[k] === need && (best === -1 || seq[k]! < seq[best]!)) best = k;
    }
    keep.add(seq[best]!);
    last = seq[best]!;
    from = best + 1;
    need -= 1;
  }
  return new Set(seq.filter((v) => !keep.has(v)));
}
