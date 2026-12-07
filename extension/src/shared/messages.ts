/**
 * Every sentence a user can see. Plain English for someone who doesn't know SEC form names:
 * name the company, say what it files in simple words, then what Redline can't do yet.
 * Descriptive only: nothing here may read as investment advice.
 */
import type { Company } from './types.ts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function parts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y!, m!, d!];
}

/** '2025-12-31' -> 'December 31, 2025' */
export function formatDate(iso: string): string {
  const [y, m, d] = parts(iso);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** '2026-07-01' -> 'July 2026' */
export function formatMonthYear(iso: string): string {
  const [y, m] = parts(iso);
  return `${MONTHS[m - 1]} ${y}`;
}

/** Whole days from a to b (b later is positive). Uses UTC so time zones can't shift it. */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** ISO date plus n days (n may be negative). */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = parts(iso);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const SUFFIXES: Record<string, string> = {
  CO: 'Co', CORP: 'Corp', INC: 'Inc', LTD: 'Ltd', LLC: 'LLC', LP: 'LP', PLC: 'PLC',
  NV: 'NV', SA: 'SA', AG: 'AG', SE: 'SE', COM: 'Com', GROUP: 'Group', HOLDINGS: 'Holdings',
};

/**
 * SEC names are often all capitals with a state tag: 'COSTCO WHOLESALE CORP /NEW'.
 * Turn them into 'Costco Wholesale Corp'. Names already in mixed case are kept as written.
 */
export function displayName(raw: string): string {
  let name = raw.trim();
  // Drop trailing state or status tags such as /DE/, /NEW, \DE\, /CN/.
  for (;;) {
    const next = name.replace(/\s*[/\\][A-Z]{2,4}[/\\]?\s*$/, '');
    if (next === name) break;
    name = next;
  }
  return name
    .split(' ')
    .map((word) => {
      const letters = word.replace(/[^A-Za-z]/g, '');
      if (letters === '' || letters !== letters.toUpperCase()) return word; // mixed case: keep
      const bare = word.replace(/[^A-Za-z]/g, '');
      if (SUFFIXES[bare]) return word.replace(bare, SUFFIXES[bare]);
      if (letters.length <= 3) return word; // short all-caps words are usually initials: AT&T, IBM, USA
      return word.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_m, pre: string, ch: string) => pre + ch.toUpperCase());
    })
    .join(' ');
}

function who(company: Company, ticker: string): string {
  return `${displayName(company.name)} (${ticker})`;
}

export interface AmendmentInfo {
  reportDate: string;
  count: number;
  latestFiled: string;
}

export const messages = {
  invalidTicker: (): string =>
    'Type a stock ticker, such as AAPL or BRK.B. Tickers are 1 to 10 letters or numbers.',

  unknownTicker: (ticker: string): string =>
    `Redline couldn't find the ticker "${ticker}" in the SEC's list of companies. Check the spelling, or try the company's main ticker. Redline only covers companies that file reports with the SEC.`,

  files20f: (c: Company, ticker: string): string =>
    `${who(c, ticker)} is based outside the United States, so it files a different kind of yearly report with the SEC (called a 20-F) instead of the 10-K that U.S. companies file. Redline can't compare 20-F reports yet.`,

  files40f: (c: Company, ticker: string): string =>
    `${who(c, ticker)} is a Canadian company, so it files its yearly report with the SEC under a Canadian system (called a 40-F) instead of the 10-K that U.S. companies file. Redline can't compare 40-F reports yet.`,

  onlyOne10k: (c: Company, ticker: string, reportDate: string): string =>
    `${who(c, ticker)} has filed only one yearly report (10-K) so far, for its year ending ${formatDate(reportDate)}. Redline needs two years of reports to show what changed, so there's nothing to compare yet.`,

  successorNo10k: (c: Company, ticker: string, successionDate: string): string =>
    `${who(c, ticker)} took over from an earlier company in SEC filings in ${formatMonthYear(successionDate)} (for example, as a new parent company) and hasn't filed a yearly report (10-K) of its own yet. Earlier yearly reports were filed under the older company's SEC record, and Redline can't follow a company across that kind of change yet.`,

  no10k: (c: Company, ticker: string): string =>
    `${who(c, ticker)} hasn't filed a yearly report (10-K) with the SEC. Some companies and funds file other kinds of reports instead. Redline can only compare 10-K reports so far.`,

  fiscalYearChange: (c: Company, ticker: string, reportDate: string): string =>
    `${who(c, ticker)} changed the dates of its business year, so its latest yearly report (10-K), for the year ending ${formatDate(reportDate)}, doesn't line up with a report for the year before. Redline can only compare reports for back-to-back years so far.`,

  missingPriorYear: (c: Company, ticker: string, reportDate: string, earlierReportDate: string): string =>
    `${who(c, ticker)} has no yearly report (10-K) for the year before its latest one, which covers the year ending ${formatDate(reportDate)}. Its closest earlier report covers the year ending ${formatDate(earlierReportDate)}. Redline can only compare reports for back-to-back years so far.`,

  priorNotFound: (c: Company, ticker: string, reportDate: string): string =>
    `Redline couldn't find the yearly report (10-K) that ${who(c, ticker)} filed for the year before the one ending ${formatDate(reportDate)}. Redline can only compare reports for back-to-back years so far.`,

  amendedNote: (c: Company, amendments: AmendmentInfo[]): string => {
    const name = displayName(c.name);
    const sorted = [...amendments].sort((a, b) => b.reportDate.localeCompare(a.reportDate));
    const pieces = sorted.map((a) => {
      const what = a.count === 1 ? `a change` : `${a.count} changes`;
      const when = a.count === 1 ? `filed ${formatDate(a.latestFiled)}` : `the latest filed ${formatDate(a.latestFiled)}`;
      return `${what} to its report for the year ending ${formatDate(a.reportDate)} (${when})`;
    });
    return `${name} later filed ${pieces.join(' and ')}. These changes are called amendments, and they usually add or fix a few parts, such as pay for top executives. Redline compares the original reports, so anything added only in an amendment isn't shown yet.`;
  },

  transitionNote: (c: Company, transitionEndDate: string): string =>
    `${displayName(c.name)} changed the dates of its business year and filed a shorter report covering the months up to ${formatDate(transitionEndDate)} (a transition report). Redline can't compare transition reports yet, so it's showing the two most recent full-year reports instead.`,

  oldReportNote: (c: Company, filingDate: string): string =>
    `These are the most recent yearly reports ${displayName(c.name)} has filed. The newer one was filed on ${formatDate(filingDate)}, more than a year and a half ago.`,

  staleNote: (): string =>
    "Redline couldn't reach the SEC just now, so this uses a saved copy of the company's filing list, which may be out of date.",
};
