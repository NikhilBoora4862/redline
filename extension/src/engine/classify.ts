/**
 * What a found section contains: real content ("present"), only a statement that the item is not required or
 * not applicable ("not-required", Items 1A and 1C), or only a pointer to text elsewhere ("pointer", PLAN.md
 * "Pointer-only section"). Same rules as scripts/draft_boundaries.py (section_body, classify).
 */
import { codePointLength, firstCodePoints, NON_WORD_CHAR, WORD_CHAR } from './chars.ts';

export type SectionItem = '1A' | '1C' | '3' | '7';
export type FoundStatus = 'present' | 'not-required' | 'pointer';

// The heading words at the start of a section: "Part I", "Item 1A.", and the item's title.
const LEAD = new RegExp(
  String.raw`^(?:part\s+[iv]+${NON_WORD_CHAR}*)?(?:items?\s*\d{1,2}\s?[a-c]?${NON_WORD_CHAR}*)?` +
    String.raw`(?:risk\s*factors|cyber\s*security|legal\s*proceedings|management.{0,100}?operations(?:\s*\(MD&A\))?)?[\s.:\-–—]*`,
  'iu',
);
const NOT_REQUIRED = /not required|not applicable/i;
const POINTER = new RegExp(
  `(?<!${WORD_CHAR})` +
    String.raw`(refer to|see|reference is made to|appears? on pages?|incorporated (herein )?by reference|(is|are) (included|set forth|contained|presented) (in|under)|appears? (in|under))` +
    `(?!${WORD_CHAR})`,
  'iu',
);

/** Not-required answers are short: the check looks at the first 400 characters of a body under 1,500. */
const NOT_REQUIRED_WINDOW = 400;
const NOT_REQUIRED_MAX_CHARS = 1500;
/** A pointer-only section is under 700 characters. */
const POINTER_MAX_CHARS = 700;

/** The section's text without its heading words, including any text that shares the heading's line. */
export function sectionBody(lines: readonly string[], start: number, end: number): string {
  return lines.slice(start, end + 1).join(' ').replace(LEAD, '');
}

export function classifySection(item: SectionItem, body: string): FoundStatus {
  const chars = codePointLength(body);
  if ((item === '1A' || item === '1C') && chars < NOT_REQUIRED_MAX_CHARS && NOT_REQUIRED.test(firstCodePoints(body, NOT_REQUIRED_WINDOW))) {
    return 'not-required';
  }
  if (chars < POINTER_MAX_CHARS && POINTER.test(body)) return 'pointer';
  return 'present';
}
