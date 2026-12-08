/**
 * Topic tags (PLAN.md "Topic tag", Phase 4). The keyword lists are frozen in topics.json (approved by Nikhil on
 * 2026-12-08; never changed without asking him). Matching, on a paragraph's original text:
 *   1. whole words: the characters just before and after a match are not letters or digits;
 *   2. any case, except a keyword written entirely in capitals ("AI", "GHG", "COVID-19"), which matches only in capitals;
 *   3. a run of spaces, line breaks or hyphens between words matches any other such run; curly and straight
 *      apostrophes are the same;
 *   4. no stemming: only the forms listed match;
 *   5. a match inside a phrase on the topic's exclude list does not count.
 * A topic is tagged once, in list order, with the keyword of its earliest match (the longest one at the same place).
 *
 * In the built extension, scripts/build.mjs writes the contents of topics.json into this module in place of the
 * JSON import, so no JSON module has to load in the service worker.
 */
import topicsFile from './topics.json' with { type: 'json' };

export interface TopicDef {
  id: string;
  label: string;
  keywords: string[];
  exclude?: string[];
}

export interface TopicTag {
  id: string;
  label: string;
  /** The keyword, as written in the list, of the earliest match (the longest one at the same place). */
  matched: string;
}

export const TOPICS: readonly TopicDef[] = (topicsFile as { topics: TopicDef[] }).topics;

interface Compiled {
  def: TopicDef;
  keywords: { keyword: string; re: RegExp }[];
  exclude: RegExp[];
}

const compiledCache = new WeakMap<readonly TopicDef[], Compiled[]>();

/** All capitals: has a letter and no lower-case letter. */
function allCapitals(keyword: string): boolean {
  return /\p{L}/u.test(keyword) && !/\p{Ll}/u.test(keyword);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A global regular expression for one keyword or exclude phrase, following rules 1-3. */
function phraseRegExp(phrase: string): RegExp {
  const words = phrase.replace(/’/g, "'").split(/[\s-]+/).filter(Boolean).map(escapeRegExp);
  const body = words.join('[\\s-]+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, allCapitals(phrase) ? 'gu' : 'giu');
}

function compile(topics: readonly TopicDef[]): Compiled[] {
  let c = compiledCache.get(topics);
  if (!c) {
    c = topics.map((def) => ({
      def,
      keywords: def.keywords.map((keyword) => ({ keyword, re: phraseRegExp(keyword) })),
      exclude: (def.exclude ?? []).map(phraseRegExp),
    }));
    compiledCache.set(topics, c);
  }
  return c;
}

function spans(re: RegExp, text: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of text.matchAll(re)) out.push([m.index, m.index + m[0].length]);
  return out;
}

/** Tags for one paragraph's text, in topic list order. */
export function tagTopics(text: string, topics: readonly TopicDef[] = TOPICS): TopicTag[] {
  const t = text.replace(/’/g, "'");
  const tags: TopicTag[] = [];
  for (const { def, keywords, exclude } of compile(topics)) {
    const excluded = exclude.flatMap((re) => spans(re, t));
    let best: { start: number; length: number; keyword: string } | null = null;
    for (const { keyword, re } of keywords) {
      for (const [start, end] of spans(re, t)) {
        if (excluded.some(([s, e]) => start >= s && end <= e)) continue;
        const length = end - start;
        if (!best || start < best.start || (start === best.start && length > best.length)) best = { start, length, keyword };
        break; // later matches of the same keyword cannot be earlier
      }
    }
    if (best) tags.push({ id: def.id, label: def.label, matched: best.keyword });
  }
  return tags;
}
