/**
 * Everything the side panel says, in plain English (Phase 3 plan, approved 2026-12-07; PLAN.md "Change score
 * display" and "Similarity"). Pure functions, so the wording is tested without a browser.
 * The successor-company case (XOM) and other lookup outcomes reuse the Phase 1 messages.
 */
import type { DisplayParagraph, ParagraphCounts, SectionState } from '../engine/compare.ts';
import type { TopicTag } from '../engine/topics.ts';
import type { SectionItem } from '../engine/classify.ts';
import { formatDate } from '../shared/messages.ts';

export const NOT_ADVICE = 'Redline describes changes in public filings. Not investment advice.';

const ITEM_1C_REQUIRED_FROM = '2023-12-15';

const TITLES: Record<SectionItem, string> = {
  '1A': 'Risk Factors (Item 1A)',
  '1C': 'Cybersecurity (Item 1C)',
  '3': 'Legal Proceedings (Item 3)',
  '7': 'Management’s Discussion and Analysis (Item 7)',
};

export function sectionTitle(item: SectionItem): string {
  return TITLES[item];
}

const year = (iso: string) => iso.slice(0, 4);
const possessive = (company: string) => `${company}’s`;

export function headerText(company: string, currentReportDate: string, priorReportDate: string): string {
  return `${company} · Yearly report (10-K) for the year ended ${formatDate(currentReportDate)}, compared with the year ended ${formatDate(priorReportDate)}`;
}

/** PLAN.md "Change score display": 0 with any change in the words reads "under 1". */
export function scoreText(score: number, similarity: number): string {
  const shown = score === 0 && similarity < 1 ? 'under 1' : String(score);
  return (
    `Change score: ${shown} out of 100. This measures how much the wording changed since last year: ` +
    '0 means the same words, 100 means entirely different words. Numbers and dates are ignored: a changed amount or date counts as the same word. ' +
    'The score measures how much the wording changed, not how important the change is. Compare the counts below.'
  );
}

/** Always all five counts, zeros included (PLAN.md "Change score display"). */
export function countsText(c: ParagraphCounts): string {
  return `Paragraphs: ${c.added} added · ${c.deleted} removed · ${c.reworded} reworded · ${c.moved} moved · ${c.unchanged} unchanged`;
}

export function flaggedText(company: string, which: 'current' | 'prior' | 'both', currentReportDate: string, priorReportDate: string): string {
  const tail =
    'Redline can’t find the sections in this kind of report yet, so it can’t compare this year with last year. You can read the reports on SEC.gov.';
  if (which === 'both') {
    return (
      `${possessive(company)} ${year(currentReportDate)} and ${year(priorReportDate)} yearly reports are organized differently from most: ` +
      `instead of the usual numbered sections, they list them in an index with page numbers. ${tail}`
    );
  }
  const date = which === 'current' ? currentReportDate : priorReportDate;
  const whose = which === 'current' ? 'this year’s report' : 'last year’s report';
  return (
    `${possessive(company)} ${year(date)} yearly report (${whose}) is organized differently from most: ` +
    `instead of the usual numbered sections, it lists them in an index with page numbers. ${tail}`
  );
}

export function sectionStateText(
  state: Exclude<SectionState, 'compared'>,
  ctx: { company: string; item: SectionItem; currentReportDate: string; pointerText?: { current: string | null; prior: string | null } },
): string {
  const { company, item, currentReportDate } = ctx;
  const title = sectionTitle(item);
  switch (state) {
    case 'pointer-only': {
      const current = ctx.pointerText?.current;
      const prior = ctx.pointerText?.prior;
      if (current) {
        return (
          `${possessive(company)} ${title} isn’t in this part of this year’s report. The section only says where to find it: “${current}” ` +
          'The text is elsewhere, for example in an annual report exhibit or another part of the filing, and Redline v1 doesn’t read exhibits, so this section has no change score.'
        );
      }
      return (
        `In ${possessive(company)} report from last year, ${title} only said where to find the text: “${prior ?? ''}” ` +
        'That text is elsewhere, for example in an annual report exhibit, and Redline v1 doesn’t read exhibits, so it can’t compare the two years and this section has no change score.'
      );
    }
    case 'not-required':
      if (item === '1C') {
        return `${possessive(company)} report says the ${title} section doesn’t apply to it. There’s nothing to compare, so this section has no change score.`;
      }
      return (
        `Smaller companies are allowed to leave out ${title}, and ${company} did in this report: the section only says it isn’t required. ` +
        'There’s nothing to compare, so it has no change score. The other sections below may still show what changed.'
      );
    case 'absent':
      if (item === '1C' && currentReportDate < ITEM_1C_REQUIRED_FROM) {
        return (
          'Companies only had to include a Cybersecurity section (Item 1C) for fiscal years ending on or after December 15, 2023, ' +
          `so ${possessive(company)} report for the year ended ${formatDate(currentReportDate)} doesn’t have one.`
        );
      }
      return (
        `Redline couldn’t find the ${title} section in ${possessive(company)} report. ` +
        'It may be combined with another section or have a different title. You can check the report on SEC.gov.'
      );
    case 'new-section':
      return (
        `New section: ${possessive(company)} report didn’t have ${title} last year, so there’s nothing to compare it with ` +
        'and no change score. Here is this year’s text.'
      );
    case 'required-but-missing':
      return (
        'Companies had to include a Cybersecurity section (Item 1C) for fiscal years ending on or after December 15, 2023, ' +
        `and ${possessive(company)} report is for the year ended ${formatDate(currentReportDate)}, but Redline couldn’t find one. ` +
        'It may be under a different heading or missing from the report. You can check the report on SEC.gov.'
      );
    case 'not-in-this-year':
      return `${possessive(company)} report from last year had ${title}, but this year’s report doesn’t include its text, so there’s no change score.`;
  }
}

const KIND_LABEL: Record<DisplayParagraph['kind'], string | null> = {
  unchanged: 'Unchanged',
  reworded: 'Reworded',
  added: 'Added',
  deleted: 'Removed',
  new: null,
};

/** Labels drawn on a paragraph, as words (never color alone): kind, then "Moved", then a minor-change marker. */
export function paragraphLabels(p: DisplayParagraph): string[] {
  const labels: string[] = [];
  const kind = KIND_LABEL[p.kind];
  if (kind) labels.push(kind);
  if (p.moved) labels.push('Moved');
  if (p.kind === 'unchanged' && p.oldText !== p.newText) {
    labels.push(p.minorEdits ? 'Only numbers, dates or punctuation changed' : 'Small wording changes');
  }
  return labels;
}

/** Only an unchanged, unmoved paragraph whose text is exactly the same in both years is folded under "Unchanged". */
export function foldedUnderUnchanged(p: DisplayParagraph): boolean {
  return p.kind === 'unchanged' && !p.moved && p.oldText === p.newText;
}

/** Phase 4: a topic tag names the topic and the word that matched (PLAN.md "Topic tag"). */
export function topicTagText(tag: TopicTag): string {
  return `${tag.label} · matched "${tag.matched}"`;
}

/** Read out before the tags of a paragraph. */
export const TOPICS_LABEL = 'Topics:';
