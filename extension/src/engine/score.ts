/**
 * Section change score (PLAN.md, Exact definitions, "Section change score"): 100 x (1 - similarity), rounded half
 * up to a whole number. Computed from the rounded similarity in whole millionths, so floating-point error cannot
 * move a half (12.5 -> 13; Python's round() would give 12).
 */
import { SIMILARITY_DECIMALS } from './thresholds.ts';

const SCALE = 10 ** SIMILARITY_DECIMALS;

export function changeScore(similarity: number): number {
  const millionths = Math.round(similarity * SCALE);
  return Math.floor(((SCALE - millionths) * 100 + SCALE / 2) / SCALE);
}
