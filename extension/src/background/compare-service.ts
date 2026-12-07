/**
 * Ticker in, comparison out (Phase 3). Uses the Phase 1 lookup for the filing pair, downloads both documents
 * through the SEC client (cached forever, rate-limited, decoded by decodeFiling), and runs compareFilings.
 * Finished comparisons are cached by both accession numbers and COMPARISON_VERSION (plan D7).
 */
import { compareFilings, type Comparison } from '../engine/compare.ts';
import { extractLines } from '../engine/text-lines.ts';
import { COMPARISON_VERSION } from '../shared/config.ts';
import type { CompareResponse, Filing, LookupResponse } from '../shared/types.ts';
import { filingDocumentUrl } from '../shared/urls.ts';
import type { Cache } from './cache.ts';
import { SecError } from './sec-client.ts';

export { COMPARISON_VERSION };

export function comparisonKey(currentAccession: string, priorAccession: string): string {
  return `comparison:${COMPARISON_VERSION}:${currentAccession}:${priorAccession}`;
}

export interface CompareDeps {
  lookup: (ticker: string, asOf: string) => Promise<LookupResponse>;
  /** A filing document's text, decoded like decodeFiling. */
  getDocument: (url: string) => Promise<{ body: string; stale: boolean }>;
  cache: Cache;
  now?: () => number;
}

const DOWNLOAD_FAILED = 'Redline couldn’t download the two yearly reports from SEC.gov. Check your internet connection and try again.';

export function createCompare(deps: CompareDeps): (ticker: string, asOf: string) => Promise<CompareResponse> {
  const now = deps.now ?? (() => Date.now());
  return async function compare(ticker, asOf) {
    const lk = await deps.lookup(ticker, asOf);
    if (!lk.ok) return lk;
    const r = lk.result;
    if (r.kind === 'no-pair') return { ok: true, kind: 'no-pair', result: r, stale: lk.stale };

    const key = comparisonKey(r.current.accession, r.prior.accession);
    const cached = await deps.cache.get(key).catch(() => undefined);
    if (cached) {
      return { ok: true, kind: 'comparison', match: r, comparison: JSON.parse(cached.body) as Comparison, fromCache: true, stale: lk.stale };
    }

    let docs: { body: string; stale: boolean }[];
    try {
      docs = [];
      for (const f of [r.current, r.prior] as Filing[]) docs.push(await deps.getDocument(filingDocumentUrl(r.company.cik, f)));
    } catch (err) {
      return { ok: false, message: err instanceof SecError ? err.message : DOWNLOAD_FAILED };
    }
    const comparison = compareFilings(
      { lines: extractLines(docs[0]!.body), reportDate: r.current.reportDate },
      { lines: extractLines(docs[1]!.body), reportDate: r.prior.reportDate },
    );
    await deps.cache.put({ key, body: JSON.stringify(comparison), fetchedAt: now() }).catch(() => undefined);
    return { ok: true, kind: 'comparison', match: r, comparison, fromCache: false, stale: lk.stale || docs.some((d) => d.stale) };
  };
}
