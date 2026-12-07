/**
 * Item headings ("Item 1A. Risk Factors") and table-of-contents entries.
 * Same rules as scripts/draft_boundaries.py (heading_item, is_toc).
 */
import { codePointLength } from './chars.ts';

const HEAD = /^(?:part\s+[iv]+\s*[,.:\-–—]?\s*)?items?\s*(\d{1,2})(?:\s?([a-c]))?(?![a-z0-9])/i;

/** The words that follow each item number in a heading (matched at the start, case ignored). */
export const TITLES: Readonly<Record<string, string>> = {
  '1': String.raw`business`,
  '1A': String.raw`risk\s*factors`,
  '1B': String.raw`unresolved`,
  '1C': String.raw`cyber\s*security`,
  '2': String.raw`propert`,
  '3': String.raw`legal\s*proceedings`,
  '4': String.raw`(mine\s*safety|submission|\(?removed|\[?reserved)`,
  '5': String.raw`market`,
  '6': String.raw`(selected|\[?reserved)`,
  '7': String.raw`management`,
  '7A': String.raw`quantitative`,
  '8': String.raw`financial\s*statements`,
};
const TITLE_AFTER_NUMBER = Object.fromEntries(Object.entries(TITLES).map(([k, t]) => [k, new RegExp(String.raw`^[\s.:\-–—]*` + t, 'i')]));
const TITLE_LINE = Object.fromEntries(Object.entries(TITLES).map(([k, t]) => [k, new RegExp('^' + t, 'i')]));

/** A line that is only a page number, page range, running page header or contents marker. */
export const PAGE_NOISE =
  /^(\(?\d{1,3}\)?|\d{1,3}\s*[-–]\s*\d{1,3}|[ivxlc]{1,6}|-\s*\d{1,3}\s*-|page \d+|f-\d+|table of contents|index|back to contents|return to table of contents|\d{1,3}\s*\|.*|.*\|\s*\d{1,3}|parts? [iv]+( (and|&) [iv]+)?( item \d{1,2}[a-c]?)?)$/i;

/** A whole-line answer such as "None." or "Not applicable." */
export const ANSWER = /^(none|not applicable|n\/a|inapplicable)\.?$/i;

const ENDS_WITH_PAGE = /\s\d{1,3}(\s*[-–]\s*\d{1,3})?$/;

/** The item a line is a heading for ("1A", "7", ...), or null. */
export function headingItem(line: string): string | null {
  const m = HEAD.exec(line);
  if (!m) return null;
  const item = (m[1]! + (m[2] ?? '')).toUpperCase();
  if (codePointLength(line) > 160) {
    // A long line is a heading only when the item's own title follows the number
    // ("Item 1A. Risk Factors. The Company qualifies ..."), not a sentence that starts with "Item 7".
    const title = TITLE_AFTER_NUMBER[item];
    const after = Array.from(line.slice(m[0].length, m[0].length + 120)).slice(0, 60).join('');
    if (!title || !title.test(after)) return null;
  }
  return item;
}

/**
 * Is the heading at lines[i] a table-of-contents entry? It is when it ends with a page number, or when another
 * item heading follows within 4 lines with only page numbers and short title-like lines in between.
 * Real sections have content, even if it is just "None".
 */
export function isTocEntry(lines: readonly string[], i: number, item: string): boolean {
  const line = lines[i]!;
  if (ENDS_WITH_PAGE.test(line) && codePointLength(line) < 140) return true;
  for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
    const next = lines[j]!;
    if (headingItem(next)) return true;
    if (PAGE_NOISE.test(next)) continue;
    const title = TITLE_LINE[item];
    if (j === i + 1 && title && codePointLength(next) < 200 && title.test(next)) continue; // "Item 7." / "Management's Discussion ..."
    if (ANSWER.test(next) || codePointLength(next) >= 60 || next.trimEnd().endsWith('.') || next.trimEnd().endsWith(':')) return false;
  }
  return false;
}
