/**
 * Engine tests are written before the engine (CLAUDE.md). Each test file loads its engine module through
 * loadEngine(), and passes until(name) as its test options:
 *   - while extension/src/engine/<name>.ts does not exist, the tests are reported as TODO;
 *   - as soon as the file exists, they run as normal tests and must pass.
 * The interfaces below are the approved engine API (Phase 2 and Phase 3 plans, 2026-12-07).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ENGINE_DIR = join(import.meta.dirname, '..', '..', 'extension', 'src', 'engine');

export type EngineName =
  | 'decode'
  | 'text-lines'
  | 'headings'
  | 'section-end'
  | 'classify'
  | 'layout'
  | 'sections'
  // Phase 3
  | 'thresholds'
  | 'normalize'
  | 'similarity'
  | 'sentences'
  | 'paragraphs'
  | 'paragraph-match'
  | 'word-diff'
  | 'score'
  | 'compare'
  // Phase 4
  | 'topics';

export function engineExists(name: EngineName): boolean {
  return existsSync(join(ENGINE_DIR, `${name}.ts`));
}

export function until(...names: EngineName[]): { todo?: string } {
  const missing = names.filter((n) => !engineExists(n));
  return missing.length ? { todo: `not written yet: ${missing.map((n) => `extension/src/engine/${n}.ts`).join(', ')}` } : {};
}

export async function loadEngine<T>(name: EngineName): Promise<T> {
  return (await import(pathToFileURL(join(ENGINE_DIR, `${name}.ts`)).href)) as T;
}

export type ItemId = '1A' | '1C' | '3' | '7';
export const ITEMS: readonly ItemId[] = ['1A', '1C', '3', '7'];

export interface DecodeModule {
  decodeFiling(bytes: Uint8Array, contentType?: string | null): string;
}
export interface TextLinesModule {
  extractLines(html: string): string[];
}
export interface HeadingsModule {
  headingItem(line: string): string | null;
  isTocEntry(lines: readonly string[], i: number, item: string): boolean;
}
export interface SectionEndModule {
  trimSectionEnd(lines: readonly string[], start: number, end: number, lineCounts: ReadonlyMap<string, number>): number;
  countLines(lines: readonly string[]): Map<string, number>;
}
export interface ClassifyModule {
  sectionBody(lines: readonly string[], start: number, end: number): string;
  classifySection(item: ItemId, body: string): 'present' | 'not-required' | 'pointer';
}
export interface LayoutModule {
  isCrossReferenceLayout(lines: readonly string[]): boolean;
}

export interface FoundSection {
  item: ItemId;
  status: 'present' | 'not-required' | 'pointer';
  startLine: number;
  endLine: number;
  text: string;
}
export interface AbsentSection {
  item: ItemId;
  status: 'absent';
  requiredButMissing: boolean;
}
export type SectionResults =
  | { flagged: false; sections: Record<ItemId, FoundSection | AbsentSection> }
  | { flagged: true; reason: 'cross-reference-layout' };
export interface SectionsModule {
  findSections(lines: readonly string[], reportDate: string): SectionResults;
}

// ---------------------------------------------------------------- Phase 3: matcher, change scores, side panel

/** The fixed thresholds (PLAN.md Exact definitions). One place only: extension/src/engine/thresholds.ts. */
export interface ThresholdsModule {
  UNCHANGED_MIN_SIMILARITY: number;
  MATCH_MIN_SIMILARITY: number;
  MIN_PARAGRAPH_CHARS: number;
  SIMILARITY_DECIMALS: number;
  /** Sentence rule: a sentence this many normalized tokens long or longer counts. */
  MIN_SENTENCE_TOKENS: number;
}
export interface SentencesModule {
  /** PLAN.md "Sentence". */
  splitSentences(text: string): string[];
  /** PLAN.md "Sentence rule": does either text have a sentence of 8+ tokens with no counterpart (>= 0.50) in the other? */
  hasUnmatchedSentence(oldText: string, newText: string): boolean;
}
export interface NormalizeModule {
  /** Normalized text as a token sequence (PLAN.md "Normalized text"); stop words are kept here. */
  normalizeTokens(text: string): string[];
  /** The fixed stop-word list (PLAN.md "Stop words"). */
  STOP_WORDS: ReadonlySet<string>;
}
export interface SimilarityModule {
  /** PLAN.md "Similarity" for two normalized token sequences, rounded to 6 decimal places. */
  similarity(a: readonly string[], b: readonly string[]): number;
}
export interface Paragraph {
  /** Display text: the section lines that make up the paragraph, joined with '\n'. */
  text: string;
  tokens: string[];
}
export interface ParagraphsModule {
  /**
   * sectionLines: the section's lines, item heading first (FoundSection.text split on '\n').
   * lineCounts: how often each exact line appears in the whole filing (countLines), for running headers.
   */
  buildParagraphs(sectionLines: readonly string[], lineCounts: ReadonlyMap<string, number>): Paragraph[];
}
export type PairLabel = 'unchanged' | 'reworded';
export interface MatchedPair {
  oldIndex: number;
  newIndex: number;
  similarity: number;
  label: PairLabel;
  /** Identical after normalization (similarity 1 before any cosine). */
  sameNormalized: boolean;
  /** Outside the longest run of matches kept in the same order (PLAN.md "Moved"). */
  moved: boolean;
}
export interface MatchOutcome {
  /** Sorted by newIndex. */
  pairs: MatchedPair[];
  /** New-year paragraph indexes with no match, ascending. */
  added: number[];
  /** Old-year paragraph indexes with no match, ascending. */
  deleted: number[];
}
export interface ParagraphMatchModule {
  /** unchanged at >= 0.95, reworded at >= 0.50, otherwise null (no match). Similarity only. */
  pairLabel(similarity: number): PairLabel | null;
  /** The label of one paragraph pair: similarity, thresholds and the Sentence rule. */
  labelParagraphPair(oldText: string, newText: string): { similarity: number; label: PairLabel | null };
  /** With text, the Sentence rule is applied to unchanged pairs; with tokens only, labels come from similarity. */
  matchParagraphs(
    oldParagraphs: readonly { tokens: readonly string[]; text?: string }[],
    newParagraphs: readonly { tokens: readonly string[]; text?: string }[],
  ): MatchOutcome;
}
export interface WordDiffPart {
  op: 'equal' | 'delete' | 'insert';
  text: string;
}
export interface WordDiffModule {
  /** equal + delete parts rebuild oldText exactly; equal + insert parts rebuild newText exactly. */
  wordDiff(oldText: string, newText: string): WordDiffPart[];
}
export interface ScoreModule {
  /** 100 x (1 - similarity), from the 6-decimal similarity in whole millionths, rounded half up. */
  changeScore(similarity: number): number;
}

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
  /** 'new' is a paragraph of a New section, shown as plain text. */
  kind: 'unchanged' | 'reworded' | 'added' | 'deleted' | 'new';
  oldText: string | null;
  newText: string | null;
  moved: boolean;
  /** Unchanged, identical after normalization, but the original text differs (numbers, dates or punctuation). */
  minorEdits: boolean;
  similarity: number | null;
  /** Word diff when both texts exist and differ, otherwise null. */
  diff: WordDiffPart[] | null;
  /**
   * Phase 4: topic tags. Present on added paragraphs (decision 3) and on paragraphs of a New section (Nikhil,
   * 2026-12-08); absent on every other kind.
   */
  topics?: TopicTag[];
  /** Present exactly when topics is: true for a paragraph of a New section (kind 'new'), false for an added one. */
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
  item: ItemId;
  state: SectionState;
  /** Whole number 0-100 for 'compared', otherwise null. */
  score: number | null;
  /** The two sections' similarity for 'compared' (1 only when identical after normalization), otherwise null. */
  similarity: number | null;
  currentStatus: SectionStatus;
  priorStatus: SectionStatus;
  /** The section text without its heading words, for each year whose section is pointer-only. */
  pointerText: { current: string | null; prior: string | null };
  /**
   * 'compared': every paragraph in display order (this year's order; a deleted paragraph comes right after the
   * paragraph paired with the closest earlier old paragraph, or first if there is none).
   * 'new-section': this year's paragraphs, kind 'new'. Otherwise empty.
   */
  paragraphs: DisplayParagraph[];
  /** For 'compared' only. */
  counts: ParagraphCounts | null;
}
export interface FilingInput {
  lines: readonly string[];
  reportDate: string;
}
export type Comparison =
  | { kind: 'flagged'; which: 'current' | 'prior' | 'both' }
  | { kind: 'compared'; sections: Record<ItemId, SectionComparison> };
export interface CompareModule {
  /** PLAN.md "New section" rules (a)-(d). requiredButMissing: this year's Item 1C is absent though required. */
  sectionState(current: SectionStatus, prior: SectionStatus, requiredButMissing: boolean): SectionState;
  compareFilings(current: FilingInput, prior: FilingInput): Comparison;
}

// ---------------------------------------------------------------- non-engine modules written test-first

const SRC_DIR = join(import.meta.dirname, '..', '..', 'extension', 'src');

/** Like until(), for a module elsewhere in extension/src, such as 'sidepanel/panel-text'. */
export function untilSource(...paths: string[]): { todo?: string } {
  const missing = paths.filter((p) => !existsSync(join(SRC_DIR, `${p}.ts`)));
  return missing.length ? { todo: `not written yet: ${missing.map((p) => `extension/src/${p}.ts`).join(', ')}` } : {};
}

export async function loadSource<T>(path: string): Promise<T> {
  return (await import(pathToFileURL(join(SRC_DIR, `${path}.ts`)).href)) as T;
}

export interface PanelTextModule {
  NOT_ADVICE: string;
  sectionTitle(item: ItemId): string;
  headerText(company: string, currentReportDate: string, priorReportDate: string): string;
  /** PLAN.md "Change score display": a score that rounds to 0 while similarity is below 1 reads "under 1". */
  scoreText(score: number, similarity: number): string;
  countsText(counts: ParagraphCounts): string;
  flaggedText(company: string, which: 'current' | 'prior' | 'both', currentReportDate: string, priorReportDate: string): string;
  sectionStateText(
    state: Exclude<SectionState, 'compared'>,
    ctx: { company: string; item: ItemId; currentReportDate: string; pointerText?: { current: string | null; prior: string | null } },
  ): string;
  /** The labels drawn on a paragraph: its kind, then "Moved", then a minor-change marker. */
  paragraphLabels(p: DisplayParagraph): string[];
  /** Only an unchanged, unmoved paragraph whose text is exactly the same in both years is folded under "Unchanged". */
  foldedUnderUnchanged(p: DisplayParagraph): boolean;
}

// ---------------------------------------------------------------- Phase 4: topic tags (plan approved 2026-12-08)

export type TopicId = 'ai' | 'tariffs' | 'cybersecurity' | 'litigation' | 'supply-chain' | 'interest-rates' | 'climate' | 'pandemics';
export const TOPIC_IDS: readonly TopicId[] = ['ai', 'tariffs', 'cybersecurity', 'litigation', 'supply-chain', 'interest-rates', 'climate', 'pandemics'];

export interface TopicDef {
  id: string;
  label: string;
  /** PLAN.md "Topic tag": whole words; all-capital keywords ("AI") match only in capitals; no stemming. */
  keywords: string[];
  /** A keyword match inside one of these phrases does not count ("business climate"). */
  exclude?: string[];
}
export interface TopicTag {
  id: string;
  label: string;
  /** The keyword, as written in the list, of the earliest match in the text (the longest one at the same place). */
  matched: string;
}
export interface TopicsModule {
  /** The topics from extension/src/engine/topics.json, in file order. */
  TOPICS: readonly TopicDef[];
  /** Tags for one paragraph's text, in topic list order. Defaults to TOPICS. */
  tagTopics(text: string, topics?: readonly TopicDef[]): TopicTag[];
}
