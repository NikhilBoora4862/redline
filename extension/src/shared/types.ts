import type { Comparison } from '../engine/compare.ts';

/** One filing from the SEC's filing history. Dates are YYYY-MM-DD. */
export interface Filing {
  form: string;
  filingDate: string;
  /** Period of report: the last day of the year the report covers. May be empty. */
  reportDate: string;
  accession: string;
  primaryDocument: string;
}

export interface Company {
  cik: number;
  name: string;
}

export interface FilingHistory {
  company: Company;
  filings: Filing[];
  /** True when every page of the company's filing history was loaded. */
  complete: boolean;
  /** True when some data came from an old cached copy because the SEC couldn't be reached. */
  stale: boolean;
}

export type NoteCode = 'amended' | 'transition-report' | 'old-report';

export interface Note {
  code: NoteCode;
  text: string;
}

export type ReasonCode =
  | 'invalid-ticker'
  | 'unknown-ticker'
  | 'files-20f'
  | 'files-40f'
  | 'successor-no-10k'
  | 'no-10k'
  | 'only-one-10k'
  | 'fiscal-year-change'
  | 'missing-prior-year'
  | 'prior-not-found';

export type MatchResult =
  | { kind: 'pair'; company: Company; ticker: string; current: Filing; prior: Filing; notes: Note[] }
  | { kind: 'no-pair'; company: Company | null; ticker: string; reason: ReasonCode; message: string };

/** Popup -> service worker. */
export interface LookupRequest {
  type: 'lookup';
  ticker: string;
}

/** Service worker -> popup. */
export type LookupResponse =
  | { ok: true; result: MatchResult; stale: boolean }
  | { ok: false; message: string };

/** Side panel -> service worker: compare this year's and last year's 10-K. */
export interface CompareRequest {
  type: 'compare';
  ticker: string;
}

/** Service worker -> side panel. */
export type CompareResponse =
  | { ok: true; kind: 'comparison'; match: Extract<MatchResult, { kind: 'pair' }>; comparison: Comparison; fromCache: boolean; stale: boolean }
  | { ok: true; kind: 'no-pair'; result: Extract<MatchResult, { kind: 'no-pair' }>; stale: boolean }
  | { ok: false; message: string };

/** Popup -> side panel (when it is already open): show this ticker. */
export interface PanelShowRequest {
  type: 'panel-show';
  ticker: string;
}
