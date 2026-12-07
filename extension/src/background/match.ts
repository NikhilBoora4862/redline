/**
 * Prior-year match: find this year's and last year's original 10-K for one company.
 * Pure function: no network, no clock. Rules (PLAN.md, flaw 6):
 *   - Only original 10-Ks are compared. 10-K/A (amendments), 10-KT (transition reports),
 *     20-F and 40-F are never used as either half of the pair.
 *   - "This year" is the 10-K with the latest period of report filed on or before `asOf`.
 *   - "Last year" is the 10-K whose period ends 349-381 days earlier (covers 52/53-week years).
 *   - Every case without a pair gets a plain-English reason.
 */
import { OLD_REPORT_DAYS, PRIOR_YEAR_MAX_DAYS, PRIOR_YEAR_MIN_DAYS } from '../shared/config.ts';
import { daysBetween, messages, type AmendmentInfo } from '../shared/messages.ts';
import type { Filing, FilingHistory, MatchResult, Note } from '../shared/types.ts';

/** The only forms the matcher looks at. Fixtures keep just these. */
export const MATCH_FORMS: ReadonlySet<string> = new Set(['10-K', '10-K/A', '10-KT', '10-KT/A', '20-F', '40-F', '8-K12B']);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isOriginal10k(f: Filing): boolean {
  return f.form === '10-K' && ISO_DATE.test(f.reportDate);
}

/** Latest period of report; for a tie, the earliest filed (a re-filed duplicate loses). */
export function latestOriginal10k(filings: readonly Filing[]): Filing | undefined {
  let best: Filing | undefined;
  for (const f of filings) {
    if (!isOriginal10k(f)) continue;
    if (!best || f.reportDate > best.reportDate || (f.reportDate === best.reportDate && f.filingDate < best.filingDate)) best = f;
  }
  return best;
}

export function isPriorYear(current: Filing, candidate: Filing): boolean {
  const d = daysBetween(candidate.reportDate, current.reportDate);
  return d >= PRIOR_YEAR_MIN_DAYS && d <= PRIOR_YEAR_MAX_DAYS;
}

/** The original 10-K for the year before `current`: closest to 365 days back, then earliest filed. */
export function findPrior(filings: readonly Filing[], current: Filing): Filing | undefined {
  let best: Filing | undefined;
  let bestOff = Infinity;
  for (const f of filings) {
    if (!isOriginal10k(f) || !isPriorYear(current, f)) continue;
    const off = Math.abs(daysBetween(f.reportDate, current.reportDate) - 365);
    if (off < bestOff || (off === bestOff && best && f.filingDate < best.filingDate)) {
      best = f;
      bestOff = off;
    }
  }
  return best;
}

function newest(filings: readonly Filing[], pred: (f: Filing) => boolean): Filing | undefined {
  let best: Filing | undefined;
  for (const f of filings) if (pred(f) && (!best || f.filingDate > best.filingDate)) best = f;
  return best;
}

export function matchPriorYear(history: FilingHistory, opts: { ticker: string; asOf: string }): MatchResult {
  const { company } = history;
  const { ticker, asOf } = opts;
  const fs = history.filings.filter((f) => f.filingDate <= asOf);
  const noPair = (reason: Extract<MatchResult, { kind: 'no-pair' }>['reason'], message: string): MatchResult =>
    ({ kind: 'no-pair', company, ticker, reason, message });

  // A company whose newest yearly report is foreign-style files 20-F or 40-F now, even if it once filed 10-Ks.
  const newestAnnual = newest(fs, (f) => f.form === '10-K' || f.form === '20-F' || f.form === '40-F');
  if (newestAnnual?.form === '20-F') return noPair('files-20f', messages.files20f(company, ticker));
  if (newestAnnual?.form === '40-F') return noPair('files-40f', messages.files40f(company, ticker));

  const current = latestOriginal10k(fs);
  if (!current) {
    const succession = newest(fs, (f) => f.form === '8-K12B');
    if (succession) return noPair('successor-no-10k', messages.successorNo10k(company, ticker, succession.filingDate));
    return noPair('no-10k', messages.no10k(company, ticker));
  }

  const prior = findPrior(fs, current);
  if (!prior) {
    const earlier = latestOriginal10k(fs.filter((f) => f.reportDate < current.reportDate));
    const transitionBetween = fs.some(
      (f) => f.form === '10-KT' && f.reportDate < current.reportDate && (!earlier || f.reportDate > earlier.reportDate),
    );
    if (transitionBetween || (earlier && daysBetween(earlier.reportDate, current.reportDate) < PRIOR_YEAR_MIN_DAYS)) {
      return noPair('fiscal-year-change', messages.fiscalYearChange(company, ticker, current.reportDate));
    }
    if (earlier) return noPair('missing-prior-year', messages.missingPriorYear(company, ticker, current.reportDate, earlier.reportDate));
    if (history.complete) return noPair('only-one-10k', messages.onlyOne10k(company, ticker, current.reportDate));
    return noPair('prior-not-found', messages.priorNotFound(company, ticker, current.reportDate));
  }

  const notes: Note[] = [];

  const amendments: AmendmentInfo[] = [];
  for (const target of [current, prior]) {
    const amends = fs.filter((f) => f.form === '10-K/A' && f.reportDate === target.reportDate);
    if (amends.length > 0) {
      const latestFiled = amends.reduce((m, f) => (f.filingDate > m ? f.filingDate : m), amends[0]!.filingDate);
      amendments.push({ reportDate: target.reportDate, count: amends.length, latestFiled });
    }
  }
  if (amendments.length > 0) notes.push({ code: 'amended', text: messages.amendedNote(company, amendments) });

  const transition = newest(fs, (f) => f.form === '10-KT' && f.reportDate > current.reportDate);
  if (transition) notes.push({ code: 'transition-report', text: messages.transitionNote(company, transition.reportDate) });

  if (daysBetween(current.filingDate, asOf) > OLD_REPORT_DAYS) {
    notes.push({ code: 'old-report', text: messages.oldReportNote(company, current.filingDate) });
  }

  return { kind: 'pair', company, ticker, current, prior, notes };
}
