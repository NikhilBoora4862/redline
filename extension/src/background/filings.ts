/**
 * Filing history from data.sec.gov/submissions.
 *
 * The main file lists at least the last year (or 1,000 filings) in column arrays.
 * Heavy filers such as banks file thousands of notices a year, so their prior-year 10-K
 * may only be in an older page. Each older page states its date range, so Redline loads
 * only the pages that can hold the prior-year report, oldest first, and stops once found.
 */
import { CACHE_TTL_MS, MAX_OLDER_PAGES, NO_10K_LOOKBACK_DAYS, PRIOR_YEAR_MAX_DAYS, SUBMISSIONS_BASE_URL } from '../shared/config.ts';
import { addDays } from '../shared/messages.ts';
import type { Filing, FilingHistory } from '../shared/types.ts';
import { findPrior, latestOriginal10k } from './match.ts';

/** What the loaders need from SecClient. Lets tests pass a fake. */
export interface JsonSource {
  getJson<T>(url: string, ttlMs: number): Promise<{ data: T; stale: boolean; fromCache: boolean }>;
}

export interface Columns {
  accessionNumber?: string[];
  form?: string[];
  filingDate?: string[];
  reportDate?: string[];
  primaryDocument?: string[];
}

interface PageRef {
  name: string;
  filingCount: number;
  filingFrom: string;
  filingTo: string;
}

interface Submissions {
  cik: string;
  name: string;
  filings: { recent: Columns; files?: PageRef[] };
}

export function submissionsUrl(cik: number): string {
  return `${SUBMISSIONS_BASE_URL}CIK${String(cik).padStart(10, '0')}.json`;
}

export function parseColumns(c: Columns): Filing[] {
  const n = c.accessionNumber?.length ?? 0;
  const out: Filing[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      form: c.form?.[i] ?? '',
      filingDate: c.filingDate?.[i] ?? '',
      reportDate: c.reportDate?.[i] ?? '',
      accession: c.accessionNumber![i]!,
      primaryDocument: c.primaryDocument?.[i] ?? '',
    });
  }
  return out;
}

/** Earliest filing date the match could need, or null when no older pages are needed. */
function historyNeededFrom(filings: readonly Filing[], asOf: string): string | null {
  const current = latestOriginal10k(filings);
  if (current) {
    if (findPrior(filings, current)) return null;
    // The prior report's period ends no earlier than this, and it is filed after its period ends.
    return addDays(current.reportDate, -PRIOR_YEAR_MAX_DAYS);
  }
  // Foreign filers and successor companies get their answer from the main file alone.
  if (filings.some((f) => f.form === '20-F' || f.form === '40-F' || f.form === '8-K12B')) return null;
  return addDays(asOf, -NO_10K_LOOKBACK_DAYS);
}

export async function loadFilingHistory(src: JsonSource, cik: number, asOf: string): Promise<FilingHistory> {
  const main = await src.getJson<Submissions>(submissionsUrl(cik), CACHE_TTL_MS.submissions);
  let stale = main.stale;
  const recent = parseColumns(main.data.filings.recent);
  const filings = recent.filter((f) => f.filingDate <= asOf);
  const pages = [...(main.data.filings.files ?? [])].sort((a, b) => a.filingFrom.localeCompare(b.filingFrom));
  const loaded = new Set<string>();

  const coveredFrom = recent.reduce((min, f) => (f.filingDate < min ? f.filingDate : min), '9999-12-31');
  const needFrom = historyNeededFrom(filings, asOf);
  if (needFrom !== null && coveredFrom > needFrom) {
    const current = latestOriginal10k(filings);
    const wanted = pages
      .filter((p) => p.filingTo >= needFrom && p.filingFrom < coveredFrom && p.filingFrom <= asOf)
      .slice(0, MAX_OLDER_PAGES);
    for (const p of wanted) {
      const r = await src.getJson<Columns>(SUBMISSIONS_BASE_URL + p.name, CACHE_TTL_MS.olderSubmissionPages);
      stale ||= r.stale;
      filings.push(...parseColumns(r.data).filter((f) => f.filingDate <= asOf));
      loaded.add(p.name);
      // Amendments to the prior year filed later may sit in pages not loaded; that only affects notes.
      if (current && findPrior(filings, current)) break;
    }
  }

  filings.sort((a, b) => b.filingDate.localeCompare(a.filingDate));
  return {
    company: { cik, name: main.data.name },
    filings,
    complete: pages.every((p) => loaded.has(p.name)),
    stale,
  };
}
