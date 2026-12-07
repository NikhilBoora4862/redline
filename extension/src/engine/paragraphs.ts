/**
 * Paragraphs of a section (PLAN.md, Exact definitions, "Paragraph").
 * The item heading line is not a paragraph, though text sharing its line is kept. Page-break lines inside the
 * section (page numbers, footers, "Table of Contents", separators, running headers: the Section end rule's lines)
 * are removed first. Then each line under MIN_PARAGRAPH_CHARS characters is merged into the next line; short lines
 * at the very end stay as their own paragraph. A short bullet line joins the previous paragraph instead (bullet rule).
 * Text joins the lines with '\n'.
 */
import { codePointLength } from './chars.ts';
import { sectionBody } from './classify.ts';
import { normalizeTokens } from './normalize.ts';
import { isPageBreakLine } from './section-end.ts';
import { MIN_PARAGRAPH_CHARS } from './thresholds.ts';

/** A line whose first character is a bullet (PLAN.md "Paragraph", bullet rule). */
const BULLET = /^[•●○◦▪■□‣∙➢]/u;

export interface Paragraph {
  text: string;
  tokens: string[];
}

export function buildParagraphs(sectionLines: readonly string[], lineCounts: ReadonlyMap<string, number>): Paragraph[] {
  if (sectionLines.length === 0) return [];
  const afterHeading = sectionBody(sectionLines, 0, 0).trim();
  const lines = [...(afterHeading ? [afterHeading] : []), ...sectionLines.slice(1)].filter((l) => !isPageBreakLine(l, lineCounts));

  const groups: string[][] = [];
  let pending: string[] = [];
  for (const line of lines) {
    const short = codePointLength(line) < MIN_PARAGRAPH_CHARS;
    if (short && BULLET.test(line)) {
      // Bullet rule: join what comes before, never the next paragraph.
      if (pending.length) {
        groups.push([...pending, line]);
        pending = [];
      } else if (groups.length) groups[groups.length - 1]!.push(line);
      else groups.push([line]);
      continue;
    }
    pending.push(line);
    if (!short) {
      groups.push(pending);
      pending = [];
    }
  }
  if (pending.length) groups.push(pending);
  const texts = groups.map((g) => g.join('\n'));
  return texts.map((text) => ({ text, tokens: normalizeTokens(text) }));
}
