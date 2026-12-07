/**
 * Section end rule (PLAN.md, Exact definitions, "Section end"): a section ends at its last content line,
 * excluding trailing page numbers, page footers, "Table of Contents" lines, running headers and separator lines.
 * Same rule as scripts/draft_boundaries.py (trim_end).
 */
import { codePointLength } from './chars.ts';
import { ANSWER, PAGE_NOISE } from './headings.ts';

const PAGE_MARK = new RegExp(
  String.raw`^(\d{1,3}\.|[a-z]{1,2}-\d{1,3}` + // "44."  "K-29"  "F-3"
    String.raw`|.{0,60}\bform 10-k\b.{0,20}?\s\d{1,3}` + // "2024 FORM 10-K 33", "Goldman Sachs 2020 Form 10-K 111"
    String.raw`|\d{1,3}\s.{0,60}\bform 10-k\b.{0,30})$`, // "24 2024 FORM 10-K"
  'iu', // u: "." and {0,60} count characters, as in Python
);
const SEPARATOR = /^[\s_\-–—=*.·•~]{3,}$/;
const CLOSING_PUNCTUATION = /[.:;,!?)]$/;
/** How often a short line must repeat in the filing to count as a running header. */
const RUNNING_HEADER_REPEATS = 10;

function letterCount(line: string): number {
  return line.match(/[a-z]/giu)?.length ?? 0;
}

/** Short, title-like line with no closing punctuation: what a running header usually looks like. */
function headerLike(line: string): boolean {
  return codePointLength(line) <= 80 && letterCount(line) >= 3 && !CLOSING_PUNCTUATION.test(line) && !ANSWER.test(line);
}

/** A short line printed on many pages, such as "Alphabet Inc." or the company name. */
function runningHeader(line: string, lineCounts: ReadonlyMap<string, number>): boolean {
  return codePointLength(line) <= 80 && letterCount(line) >= 3 && !ANSWER.test(line) && (lineCounts.get(line) ?? 0) >= RUNNING_HEADER_REPEATS;
}

/** A page number, page footer, "Table of Contents" line, separator or running header. Also used inside sections (paragraphs.ts). */
export function isPageBreakLine(line: string, lineCounts: ReadonlyMap<string, number>): boolean {
  return PAGE_NOISE.test(line) || PAGE_MARK.test(line) || SEPARATOR.test(line) || runningHeader(line, lineCounts);
}

/** How many times each exact line appears in the filing. Build once per filing for trimSectionEnd. */
export function countLines(lines: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const l of lines) counts.set(l, (counts.get(l) ?? 0) + 1);
  return counts;
}

/**
 * The 0-based index of a section's last content line, between start and end inclusive.
 * lines: the filing's text lines; start: the item heading line; end: the line just before the next item heading;
 * lineCounts: how often each exact line appears in the whole filing (see countLines).
 * Drops the page-break block at the end: page numbers, footers, "Table of Contents", separators, and running
 * headers (title-like lines that repeat, or that come after a page number). The heading line is never dropped.
 */
export function trimSectionEnd(lines: readonly string[], start: number, end: number, lineCounts: ReadonlyMap<string, number>): number {
  let run = end;
  while (run > start && (isPageBreakLine(lines[run]!, lineCounts) || headerLike(lines[run]!))) run -= 1;
  // lines run+1..end are all page-break or title-like lines; cut at the first real page-break line among them
  for (let i = run + 1; i <= end; i++) {
    if (isPageBreakLine(lines[i]!, lineCounts)) return i - 1;
  }
  return end;
}
