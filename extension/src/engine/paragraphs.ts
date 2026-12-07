/**
 * Paragraphs of a section (PLAN.md, Exact definitions, "Paragraph").
 * The item heading line is not a paragraph, though text sharing its line is kept. Page-break lines inside the
 * section (page numbers, footers, "Table of Contents", separators, running headers: the Section end rule's lines)
 * are removed first. Then each line under MIN_PARAGRAPH_CHARS characters is merged into the next line; short lines
 * at the very end stay as their own paragraph. Text joins the lines with '\n'.
 */
import { codePointLength } from './chars.ts';
import { sectionBody } from './classify.ts';
import { normalizeTokens } from './normalize.ts';
import { isPageBreakLine } from './section-end.ts';
import { MIN_PARAGRAPH_CHARS } from './thresholds.ts';

export interface Paragraph {
  text: string;
  tokens: string[];
}

export function buildParagraphs(sectionLines: readonly string[], lineCounts: ReadonlyMap<string, number>): Paragraph[] {
  if (sectionLines.length === 0) return [];
  const afterHeading = sectionBody(sectionLines, 0, 0).trim();
  const lines = [...(afterHeading ? [afterHeading] : []), ...sectionLines.slice(1)].filter((l) => !isPageBreakLine(l, lineCounts));

  const texts: string[] = [];
  let pending: string[] = [];
  for (const line of lines) {
    pending.push(line);
    if (codePointLength(line) >= MIN_PARAGRAPH_CHARS) {
      texts.push(pending.join('\n'));
      pending = [];
    }
  }
  if (pending.length) texts.push(pending.join('\n'));
  return texts.map((text) => ({ text, tokens: normalizeTokens(text) }));
}
