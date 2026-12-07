/**
 * Small text helpers that make the engine's rules behave exactly like the Python drafting rules
 * (scripts/draft_boundaries.py), whose output the reviewed boundaries come from.
 */

/** Length in characters (code points), like Python's len(); JavaScript's .length counts UTF-16 units. */
export function codePointLength(s: string): number {
  let n = s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        n -= 1;
        i += 1;
      }
    }
  }
  return n;
}

/** The first n characters (code points), like Python's s[:n]. */
export function firstCodePoints(s: string, n: number): string {
  if (s.length <= n) return s;
  return Array.from(s.slice(0, 2 * n)).slice(0, n).join('');
}

/** A Unicode word character, like Python's \w (letters, digits, underscore). Use with the u flag. */
export const WORD_CHAR = String.raw`[\p{L}\p{N}_]`;
/** A non-word character, like Python's \W. Use with the u flag. */
export const NON_WORD_CHAR = String.raw`[^\p{L}\p{N}_]`;
