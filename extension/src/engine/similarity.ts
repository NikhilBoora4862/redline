/**
 * Similarity (PLAN.md, Exact definitions, "Similarity"), for two paragraphs or two sections, in this order:
 *   1. 1 if the normalized token sequences are identical (stop words included), before any cosine;
 *   2. 0 if either has no tokens left after stop words are removed;
 *   3. otherwise the cosine of the term-frequency vectors, stop words removed.
 * Rounded to SIMILARITY_DECIMALS places. Numbers and dates are not ignored: they are placeholder tokens
 * (_num_, _money_, _pct_, _date_) and count like words.
 */
import { STOP_WORDS } from './normalize.ts';
import { SIMILARITY_DECIMALS } from './thresholds.ts';

const SCALE = 10 ** SIMILARITY_DECIMALS;

export function roundSimilarity(x: number): number {
  return Math.round(x * SCALE) / SCALE;
}

/** Term frequencies without stop words, and the squared length of that vector. */
export function termVector(tokens: readonly string[]): { tf: Map<string, number>; norm2: number } {
  const tf = new Map<string, number>();
  for (const t of tokens) if (!STOP_WORDS.has(t)) tf.set(t, (tf.get(t) ?? 0) + 1);
  let norm2 = 0;
  for (const c of tf.values()) norm2 += c * c;
  return { tf, norm2 };
}

/** Cosine from a dot product and two squared lengths, rounded. All three are whole numbers, so this is exact up to the final division. */
export function cosine(dot: number, norm2a: number, norm2b: number): number {
  if (norm2a === 0 || norm2b === 0) return 0;
  return roundSimilarity(dot / Math.sqrt(norm2a * norm2b));
}

export function sameTokens(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function similarity(a: readonly string[], b: readonly string[]): number {
  if (sameTokens(a, b)) return 1;
  const va = termVector(a);
  const vb = termVector(b);
  const [small, large] = va.tf.size <= vb.tf.size ? [va.tf, vb.tf] : [vb.tf, va.tf];
  let dot = 0;
  for (const [t, c] of small) dot += c * (large.get(t) ?? 0);
  return cosine(dot, va.norm2, vb.norm2);
}
