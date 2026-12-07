/**
 * Section finder (Phase 2): Items 1A (Risk Factors), 1C (Cybersecurity), 3 (Legal Proceedings) and 7 (MD&A).
 * Input is the filing's text lines (extractLines). Same rules as scripts/draft_boundaries.py, whose reviewed
 * output is the test set:
 *   - a section starts at the first heading for its item that is not a table-of-contents entry;
 *   - it ends before the next heading of another item, trimmed by the Section end rule;
 *   - its status is present, not-required or pointer (classify.ts), or absent if no heading is found.
 * A filing laid out with a Form 10-K cross-reference index is flagged and gets no boundaries.
 */
import { classifySection, sectionBody, type FoundStatus, type SectionItem } from './classify.ts';
import { headingItem, isTocEntry } from './headings.ts';
import { isCrossReferenceLayout } from './layout.ts';
import { countLines, trimSectionEnd } from './section-end.ts';

export type { SectionItem } from './classify.ts';
export const SECTION_ITEMS: readonly SectionItem[] = ['1A', '1C', '3', '7'];

/** Item 1C (Cybersecurity) is required for fiscal years ending on or after this date. */
export const ITEM_1C_REQUIRED_FROM = '2023-12-15';

export interface FoundSection {
  item: SectionItem;
  status: FoundStatus;
  /** 0-based index of the item heading line. */
  startLine: number;
  /** 0-based index of the last content line (inclusive). */
  endLine: number;
  /** The section's lines, joined with newlines. */
  text: string;
}

export interface AbsentSection {
  item: SectionItem;
  status: 'absent';
  /** True for a missing Item 1C in a fiscal year when Item 1C was required. */
  requiredButMissing: boolean;
}

export type SectionResults =
  | { flagged: false; sections: Record<SectionItem, FoundSection | AbsentSection> }
  | { flagged: true; reason: 'cross-reference-layout' };

/**
 * Find the four sections in a filing's text lines.
 * reportDate: the filing's period of report (fiscal year end), YYYY-MM-DD.
 */
export function findSections(lines: readonly string[], reportDate: string): SectionResults {
  if (isCrossReferenceLayout(lines)) return { flagged: true, reason: 'cross-reference-layout' };

  const heads: { line: number; item: string }[] = [];
  lines.forEach((l, i) => {
    const item = headingItem(l);
    if (item) heads.push({ line: i, item });
  });
  const lineCounts = countLines(lines);

  const sections = {} as Record<SectionItem, FoundSection | AbsentSection>;
  for (const item of SECTION_ITEMS) {
    const start = heads.find((h) => h.item === item && !isTocEntry(lines, h.line, item))?.line;
    if (start === undefined) {
      sections[item] = { item, status: 'absent', requiredButMissing: item === '1C' && reportDate >= ITEM_1C_REQUIRED_FROM };
      continue;
    }
    // The table of contents always comes before the real heading, so the next heading of another item ends the section.
    const next = heads.find((h) => h.line > start && h.item !== item)?.line ?? lines.length;
    const endLine = trimSectionEnd(lines, start, next - 1, lineCounts);
    sections[item] = {
      item,
      status: classifySection(item, sectionBody(lines, start, endLine)),
      startLine: start,
      endLine,
      text: lines.slice(start, endLine + 1).join('\n'),
    };
  }
  return { flagged: false, sections };
}
