/**
 * Sentences and the Sentence rule (PLAN.md, Exact definitions, "Sentence" and "Sentence rule").
 * A matched pair at UNCHANGED_MIN_SIMILARITY or higher that is not identical after normalization is reworded when either version has
 * a sentence of MIN_SENTENCE_TOKENS or more tokens with no counterpart (similarity >= MATCH_MIN_SIMILARITY) in the other.
 */
import { normalizeTokens } from './normalize.ts';
import { similarity } from './similarity.ts';
import { MATCH_MIN_SIMILARITY, MIN_SENTENCE_TOKENS } from './thresholds.ts';

/** Abbreviations whose period never ends a sentence, matched with capitals as written. */
const ABBREVIATIONS = new Set(
  'Inc. Corp. Co. Ltd. No. Nos. Mr. Mrs. Ms. Dr. St. Jr. Sr. vs. Sec. Jan. Feb. Mar. Apr. Jun. Jul. Aug. Sep. Sept. Oct. Nov. Dec.'.split(' '),
);
/** Sentence end: . ! or ? (any run), then closing quotes or brackets, then whitespace or the end. */
const END = /[.!?]+[”’"')\]]*(?=\s|$)/gu;
const OPENING = /^[“‘"'(\[]+/u;
const LETTERS_WITH_PERIODS = /^\p{L}(?:\.\p{L})*$/u; // "S", "U.S", "e.g"

function periodEndsSentence(line: string, terminatorStart: number): boolean {
  const wordStart = line.lastIndexOf(' ', terminatorStart - 1) + 1;
  const word = line.slice(wordStart, terminatorStart).replace(OPENING, '');
  if (LETTERS_WITH_PERIODS.test(word)) return false; // initials, U.S., e.g.
  return !ABBREVIATIONS.has(`${word}.`);
}

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+/gu, ' ');
    let start = 0;
    for (const m of line.matchAll(END)) {
      const terms = m[0].match(/^[.!?]+/u)![0];
      if (terms === '.' && !periodEndsSentence(line, m.index)) continue;
      const end = m.index + m[0].length;
      const s = line.slice(start, end).trim();
      if (s) out.push(s);
      start = end;
    }
    const rest = line.slice(start).trim();
    if (rest) out.push(rest);
  }
  return out;
}

function unmatchedFrom(from: string[][], other: string[][]): boolean {
  return from.some((s) => s.length >= MIN_SENTENCE_TOKENS && !other.some((o) => similarity(s, o) >= MATCH_MIN_SIMILARITY));
}

export function hasUnmatchedSentence(oldText: string, newText: string): boolean {
  const a = splitSentences(oldText).map(normalizeTokens);
  const b = splitSentences(newText).map(normalizeTokens);
  return unmatchedFrom(a, b) || unmatchedFrom(b, a);
}
