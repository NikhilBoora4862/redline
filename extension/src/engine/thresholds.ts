/**
 * The fixed Phase 3 thresholds (PLAN.md, Exact definitions). This is the only place they are written.
 * tests/unit/thresholds.test.ts fails if any of them changes: changing one is Nikhil's decision, never a fix.
 */

/** A matched paragraph pair with similarity at or above this is "unchanged". */
export const UNCHANGED_MIN_SIMILARITY = 0.95;
/** Paragraphs pair only at or above this similarity; below it they are added or deleted. */
export const MATCH_MIN_SIMILARITY = 0.5;
/** A section line shorter than this (in characters) is merged into the next line. */
export const MIN_PARAGRAPH_CHARS = 40;
/** Similarities are rounded to this many decimal places before any comparison or score. */
export const SIMILARITY_DECIMALS = 6;
/** Sentence rule: only sentences with at least this many normalized tokens count. */
export const MIN_SENTENCE_TOKENS = 8;
