/**
 * Compare two filings section by section (PLAN.md, Exact definitions: "New section" rules (a)-(d), "Paragraph
 * match", "Moved", "Sentence rule", "Section change score"). Pure function: filing lines in, results out.
 */
import { sectionBody, type SectionItem } from './classify.ts';
import { matchParagraphs } from './paragraph-match.ts';
import { buildParagraphs, type Paragraph } from './paragraphs.ts';
import { changeScore } from './score.ts';
import { countLines } from './section-end.ts';
import { findSections, SECTION_ITEMS, type AbsentSection, type FoundSection } from './sections.ts';
import { similarity } from './similarity.ts';
import { tagTopics, type TopicTag } from './topics.ts';
import { wordDiff, type WordDiffPart } from './word-diff.ts';

export type SectionStatus = 'present' | 'not-required' | 'pointer' | 'absent';
export type SectionState =
  | 'compared'
  | 'new-section'
  | 'pointer-only'
  | 'not-required'
  | 'absent'
  | 'required-but-missing'
  | 'not-in-this-year';

export interface DisplayParagraph {
  kind: 'unchanged' | 'reworded' | 'added' | 'deleted' | 'new';
  oldText: string | null;
  newText: string | null;
  moved: boolean;
  /** Unchanged, identical after normalization, but the original text differs (numbers, dates or punctuation). */
  minorEdits: boolean;
  similarity: number | null;
  /** Word diff when both texts exist and differ. */
  diff: WordDiffPart[] | null;
  /**
   * Phase 4 topic tags (PLAN.md "Topic tag"): only on added paragraphs and on the paragraphs of a New section;
   * absent on every other kind.
   */
  topics?: TopicTag[];
  /** Present exactly when topics is: true for a New section's paragraphs (kind 'new'), false for added ones. */
  inNewSection?: boolean;
}

export interface ParagraphCounts {
  unchanged: number;
  reworded: number;
  added: number;
  deleted: number;
  moved: number;
}

export interface SectionComparison {
  item: SectionItem;
  state: SectionState;
  score: number | null;
  /** The two sections' similarity for 'compared' (1 only when identical after normalization), otherwise null. */
  similarity: number | null;
  currentStatus: SectionStatus;
  priorStatus: SectionStatus;
  pointerText: { current: string | null; prior: string | null };
  paragraphs: DisplayParagraph[];
  counts: ParagraphCounts | null;
}

export interface FilingInput {
  lines: readonly string[];
  reportDate: string;
}

export type Comparison =
  | { kind: 'flagged'; which: 'current' | 'prior' | 'both' }
  | { kind: 'compared'; sections: Record<SectionItem, SectionComparison> };

/** PLAN.md "New section" rules (a)-(d). */
export function sectionState(current: SectionStatus, prior: SectionStatus, requiredButMissing: boolean): SectionState {
  const priorHadIt = prior === 'present' || prior === 'pointer';
  switch (current) {
    case 'absent':
      if (requiredButMissing) return 'required-but-missing';
      return priorHadIt ? 'not-in-this-year' : 'absent';
    case 'not-required':
      return priorHadIt ? 'not-in-this-year' : 'not-required';
    case 'pointer':
      return 'pointer-only';
    case 'present':
      if (prior === 'present') return 'compared';
      if (prior === 'pointer') return 'pointer-only';
      return 'new-section';
  }
}

interface Side {
  lines: readonly string[];
  counts: Map<string, number>;
  section: FoundSection | AbsentSection;
}

const statusOf = (s: FoundSection | AbsentSection): SectionStatus => s.status;

function paragraphsOf(side: Side): Paragraph[] {
  const s = side.section;
  return s.status === 'absent' ? [] : buildParagraphs(s.text.split('\n'), side.counts);
}

function pointerTextOf(side: Side): string | null {
  const s = side.section;
  return s.status === 'pointer' ? sectionBody(side.lines, s.startLine, s.endLine) : null;
}

function compareParagraphs(oldP: Paragraph[], newP: Paragraph[]): { paragraphs: DisplayParagraph[]; counts: ParagraphCounts } {
  const m = matchParagraphs(oldP, newP);
  const byNew = new Map(m.pairs.map((p) => [p.newIndex, p]));
  const newOfOld = new Map(m.pairs.map((p) => [p.oldIndex, p.newIndex]));

  // A deleted paragraph goes right after the paragraph paired with the closest earlier old paragraph, or first.
  const deletedFirst: number[] = [];
  const deletedAfter = new Map<number, number[]>();
  for (const i of m.deleted) {
    let anchor: number | undefined;
    for (let k = i - 1; k >= 0 && anchor === undefined; k--) anchor = newOfOld.get(k);
    if (anchor === undefined) deletedFirst.push(i);
    else deletedAfter.set(anchor, [...(deletedAfter.get(anchor) ?? []), i]);
  }

  const deleted = (i: number): DisplayParagraph => ({
    kind: 'deleted', oldText: oldP[i]!.text, newText: null, moved: false, minorEdits: false, similarity: null, diff: null,
  });
  const out: DisplayParagraph[] = deletedFirst.map(deleted);
  newP.forEach((p, j) => {
    const pair = byNew.get(j);
    if (pair) {
      const oldText = oldP[pair.oldIndex]!.text;
      const differs = oldText !== p.text;
      out.push({
        kind: pair.label,
        oldText,
        newText: p.text,
        moved: pair.moved,
        minorEdits: pair.label === 'unchanged' && pair.sameNormalized && differs,
        similarity: pair.similarity,
        diff: differs ? wordDiff(oldText, p.text) : null,
      });
    } else {
      out.push({
        kind: 'added', oldText: null, newText: p.text, moved: false, minorEdits: false, similarity: null, diff: null,
        topics: tagTopics(p.text), inNewSection: false,
      });
    }
    for (const i of deletedAfter.get(j) ?? []) out.push(deleted(i));
  });

  return {
    paragraphs: out,
    counts: {
      unchanged: m.pairs.filter((p) => p.label === 'unchanged').length,
      reworded: m.pairs.filter((p) => p.label === 'reworded').length,
      added: m.added.length,
      deleted: m.deleted.length,
      moved: m.pairs.filter((p) => p.moved).length,
    },
  };
}

function compareSection(item: SectionItem, cur: Side, pri: Side): SectionComparison {
  const currentStatus = statusOf(cur.section);
  const priorStatus = statusOf(pri.section);
  const requiredButMissing = cur.section.status === 'absent' && cur.section.requiredButMissing;
  const state = sectionState(currentStatus, priorStatus, requiredButMissing);
  const base: SectionComparison = {
    item,
    state,
    score: null,
    similarity: null,
    currentStatus,
    priorStatus,
    pointerText: { current: pointerTextOf(cur), prior: pointerTextOf(pri) },
    paragraphs: [],
    counts: null,
  };
  if (state === 'new-section') {
    base.paragraphs = paragraphsOf(cur).map((p) => ({
      kind: 'new', oldText: null, newText: p.text, moved: false, minorEdits: false, similarity: null, diff: null,
      topics: tagTopics(p.text), inNewSection: true,
    }));
  } else if (state === 'compared') {
    const oldP = paragraphsOf(pri);
    const newP = paragraphsOf(cur);
    const { paragraphs, counts } = compareParagraphs(oldP, newP);
    base.paragraphs = paragraphs;
    base.counts = counts;
    base.similarity = similarity(oldP.flatMap((p) => p.tokens), newP.flatMap((p) => p.tokens));
    base.score = changeScore(base.similarity);
  }
  return base;
}

export function compareFilings(current: FilingInput, prior: FilingInput): Comparison {
  const cur = findSections(current.lines, current.reportDate);
  const pri = findSections(prior.lines, prior.reportDate);
  if (cur.flagged || pri.flagged) {
    return { kind: 'flagged', which: cur.flagged && pri.flagged ? 'both' : cur.flagged ? 'current' : 'prior' };
  }
  const curCounts = countLines(current.lines);
  const priCounts = countLines(prior.lines);
  const sections = {} as Record<SectionItem, SectionComparison>;
  for (const item of SECTION_ITEMS) {
    sections[item] = compareSection(
      item,
      { lines: current.lines, counts: curCounts, section: cur.sections[item] },
      { lines: prior.lines, counts: priCounts, section: pri.sections[item] },
    );
  }
  return { kind: 'compared', sections };
}

