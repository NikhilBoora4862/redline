/** Every network and timing setting for Redline, in one place. */

/** Project-only contact address. Never a personal email (see CLAUDE.md). */
export const SEC_CONTACT_EMAIL = 'redlineproject68@gmail.com';

/** The SEC asks automated tools to identify themselves with a contact email. */
export const SEC_USER_AGENT = `Redline research ${SEC_CONTACT_EMAIL}`;

/** The only hosts Redline may contact (the Redline Index is added in Phase 5). */
export const ALLOWED_HOSTS: readonly string[] = ['www.sec.gov', 'data.sec.gov'];

/** 2 requests per second: requests start at least 500 ms apart. SEC's cap is 10/s. */
export const SEC_MIN_INTERVAL_MS = 500;
/**
 * Safety margin on top of the 2-per-second rule. A live test on 2026-12-08 saw two requests 496 ms apart: Node timers
 * can wake a few milliseconds early, and the limiter then used the wall clock. Requests are now spaced 520 ms apart on a
 * monotonic clock, so the rule (500 ms) holds with room to spare. The rule itself is unchanged.
 */
export const SEC_SPACING_MARGIN_MS = 20;
export const SEC_REQUEST_SPACING_MS = SEC_MIN_INTERVAL_MS + SEC_SPACING_MARGIN_MS;

/** Retries for "busy" answers (429, 5xx). */
export const SEC_MAX_RETRIES = 2;
export const SEC_DEFAULT_RETRY_MS = 2000;
export const SEC_MAX_RETRY_MS = 30_000;

export const TICKER_FILE_URL = 'https://www.sec.gov/files/company_tickers.json';
export const SUBMISSIONS_BASE_URL = 'https://data.sec.gov/submissions/';
export const ARCHIVES_BASE_URL = 'https://www.sec.gov/Archives/edgar/data/';

const HOUR = 3600 * 1000;
/** How long a cached copy counts as fresh. Filing documents never change, so they never expire. */
export const CACHE_TTL_MS = {
  tickerFile: 24 * HOUR,
  submissions: 6 * HOUR,
  olderSubmissionPages: 7 * 24 * HOUR,
  filingDocument: Infinity,
} as const;

/** A prior-year report's period ends 349-381 days before the current one (covers 52/53-week years). */
export const PRIOR_YEAR_MIN_DAYS = 349;
export const PRIOR_YEAR_MAX_DAYS = 381;

/** When there is no 10-K in the main history file, look back this far in older pages. */
export const NO_10K_LOOKBACK_DAYS = 800;
/** Safety cap on older history pages loaded for one lookup. */
export const MAX_OLDER_PAGES = 30;

/** A newest report filed longer ago than this gets an "old report" note (about 18 months). */
export const OLD_REPORT_DAYS = 548;

/**
 * Finished comparisons are cached under both accession numbers and this version (plan D7).
 * Change it whenever the engine's output can change, so old cached results are not shown.
 */
export const COMPARISON_VERSION = 'phase4-1';
