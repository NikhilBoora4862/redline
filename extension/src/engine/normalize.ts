/**
 * Normalized text (PLAN.md, Exact definitions, "Normalized text" and "Stop words").
 * Lowercase; item numbers removed; then dates, dollar amounts, percentages and other numbers become the
 * placeholder tokens _date_, _money_, _pct_ and _num_, which are kept and counted like words; a possessive 's is
 * dropped; tokens are runs of letters, digits and underscores. Stop words stay in the token sequence: they are
 * removed only when a cosine is computed (similarity.ts).
 */

/** PLAN.md "Stop words" (114 words). Negations and modal verbs are deliberately not here. */
export const STOP_WORDS: ReadonlySet<string> = new Set(
  (
    'a, an, the, this, that, these, those, and, or, but, if, as, than, then, so, because, while, whether, also, ' +
    'of, to, in, on, at, by, for, from, with, into, onto, upon, about, over, under, between, through, during, before, after, ' +
    'above, below, within, against, among, across, toward, towards, via, per, ' +
    'is, are, was, were, be, been, being, am, has, have, had, having, do, does, did, doing, ' +
    'it, its, itself, they, them, their, theirs, themselves, we, us, our, ours, ourselves, he, him, his, she, her, hers, ' +
    'i, me, my, you, your, yours, which, who, whom, whose, what, where, when, how, why, there, here, ' +
    'such, any, each, other, some, all, both, more, most, same, own, only, very'
  ).split(', '),
);

const W = String.raw`[\p{L}\p{N}_]`; // a token character
const NOT_BEFORE = `(?<!${W})`;
const NOT_AFTER = `(?!${W})`;

// "Item 1A", "Items 7 and 7A", "item 7, 7A or 8"
const ITEM_NUMBERS = new RegExp(
  `${NOT_BEFORE}items?\\s*\\d{1,2}[a-c]?${NOT_AFTER}(?:\\s*(?:,|and|&|or|through|to)\\s*\\d{1,2}[a-c]?${NOT_AFTER})*`,
  'gu',
);

// A month name followed by a day, a year or both. Longer names first so "september" is not read as "sep".
const MONTH = 'january|february|march|april|may|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec';
const DAY_YEAR = String.raw`\d{1,2}(?:st|nd|rd|th)?${NOT_AFTER}(?:,?\s+\d{4}${NOT_AFTER})?|\d{4}${NOT_AFTER}`;
const NAMED_DATE = new RegExp(`${NOT_BEFORE}(?:${MONTH})${NOT_AFTER}\\.?,?\\s+(?:${DAY_YEAR})`, 'gu');
const NUMERIC_DATE = new RegExp(String.raw`${NOT_BEFORE}\d{1,2}/\d{1,2}/(?:\d{4}|\d{2})${NOT_AFTER}`, 'gu');

const NUMBER = String.raw`\d+(?:[.,]\d+)*`;
const MONEY = new RegExp(String.raw`\$\s?${NUMBER}(?:\s+(?:thousand|million|billion|trillion)${NOT_AFTER})?`, 'gu');
const PERCENT = new RegExp(`${NOT_BEFORE}${NUMBER}\\s?(?:%|percent${NOT_AFTER})`, 'gu');
const PLAIN_NUMBER = new RegExp(`${NOT_BEFORE}${NUMBER}${NOT_AFTER}`, 'gu');

const POSSESSIVE = new RegExp(`['’]s${NOT_AFTER}`, 'gu');
const TOKEN = new RegExp(`${W}+`, 'gu');

export function normalizeTokens(text: string): string[] {
  const t = text
    .toLowerCase()
    .replace(ITEM_NUMBERS, ' ')
    .replace(NAMED_DATE, ' _date_ ')
    .replace(NUMERIC_DATE, ' _date_ ')
    .replace(MONEY, ' _money_ ')
    .replace(PERCENT, ' _pct_ ')
    .replace(PLAIN_NUMBER, ' _num_ ')
    .replace(POSSESSIVE, '');
  return t.match(TOKEN) ?? [];
}
