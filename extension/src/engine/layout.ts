/**
 * Cross-reference layout: some 10-Ks are laid out as an annual report and list the items in a
 * "Form 10-K cross-reference index" (item, title, page numbers) instead of using "Item 1A" headings in the text.
 * Redline v1 cannot find sections in this layout; findSections flags these filings (Phase 2, option A).
 */

const INDEX_TITLE = /^form 10-k cross[\s-]?reference index\b/i;
// An index entry: "Item 1A. Risk Factors 26-33" (GE) or "1A. Risk Factors 48–62" (Citigroup).
const INDEX_ENTRY = /^(?:item\s*)?\d{1,2}[a-c]?\.\s+\S/i;
/** The entries must start within this many lines of the index title... */
const WINDOW = 12;
/** ...and there must be at least this many of them. A contents line that only names the index has none. */
const MIN_ENTRIES = 3;

export function isCrossReferenceLayout(lines: readonly string[]): boolean {
  for (let i = 0; i < lines.length; i++) {
    if (!INDEX_TITLE.test(lines[i]!)) continue;
    let entries = 0;
    for (let j = i + 1; j < Math.min(i + 1 + WINDOW, lines.length); j++) if (INDEX_ENTRY.test(lines[j]!)) entries += 1;
    if (entries >= MIN_ENTRIES) return true;
  }
  return false;
}
