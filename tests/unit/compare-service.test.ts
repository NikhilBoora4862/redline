/**
 * The service worker's comparison (Phase 3): ticker -> filing pair (Phase 1 lookup) -> both documents (SEC client:
 * cached, rate-limited, decoded like decodeFiling) -> compareFilings. Finished comparisons are cached by both
 * accession numbers and the comparison version (plan D7).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryCache } from '../../extension/src/background/cache.ts';
import { untilSource, loadSource } from '../support/engine.ts';
import type { LookupResponse, Filing, Company } from '../../extension/src/shared/types.ts';

interface CompareServiceModule {
  COMPARISON_VERSION: string;
  comparisonKey(currentAccession: string, priorAccession: string): string;
  createCompare(deps: {
    lookup: (ticker: string, asOf: string) => Promise<LookupResponse>;
    getDocument: (url: string) => Promise<{ body: string; stale: boolean }>;
    cache: MemoryCache;
    now?: () => number;
  }): (ticker: string, asOf: string) => Promise<any>;
}

const opts = untilSource('background/compare-service');
const load = () => loadSource<CompareServiceModule>('background/compare-service');

const company: Company = { cik: 320193, name: 'Apple Inc.' };
const cur: Filing = { form: '10-K', filingDate: '2025-10-31', reportDate: '2025-09-27', accession: '0000320193-25-000079', primaryDocument: 'aapl-20250927.htm' };
const pri: Filing = { form: '10-K', filingDate: '2024-11-01', reportDate: '2024-09-28', accession: '0000320193-24-000123', primaryDocument: 'aapl-20240928.htm' };

const RISK_OLD = 'Our suppliers in Asia manufacture most components for our phones and laptops.';
const RISK_NEW = 'Our suppliers in Asia and India manufacture many components for our phones, tablets and laptops.';
const doc = (risk: string) =>
  `<html><body><p>Item 1A. Risk Factors</p><p>${risk}</p><p>Item 1C. Cybersecurity</p><p>Hackers frequently attempt to breach our networks and steal customer records.</p>` +
  '<p>Item 3. Legal Proceedings</p><p>A shareholder lawsuit filed in Delaware alleges that the directors breached their duties.</p>' +
  '<p>Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations</p><p>Net sales increased because customers bought more laptops and phones.</p>' +
  '<p>Item 8. Financial Statements and Supplementary Data</p><p>The statements follow on the next pages of this report.</p></body></html>';

function deps(lookupResult: LookupResponse) {
  const fetched: string[] = [];
  return {
    fetched,
    cache: new MemoryCache(),
    lookup: async () => lookupResult,
    getDocument: async (url: string) => {
      fetched.push(url);
      return { body: url.includes('20250927') ? doc(RISK_NEW) : doc(RISK_OLD), stale: false };
    },
  };
}

describe('compare service', () => {
  test('cache key uses both accession numbers and the comparison version', opts, async () => {
    const { comparisonKey, COMPARISON_VERSION } = await load();
    assert.ok(COMPARISON_VERSION.length > 0);
    assert.equal(comparisonKey('A-1', 'B-2'), `comparison:${COMPARISON_VERSION}:A-1:B-2`);
  });

  test('a filing pair is downloaded from SEC.gov and compared', opts, async () => {
    const { createCompare } = await load();
    const d = deps({ ok: true, stale: false, result: { kind: 'pair', company, ticker: 'AAPL', current: cur, prior: pri, notes: [] } });
    const r = await createCompare(d)('AAPL', '2026-12-07');
    assert.equal(r.ok, true);
    assert.equal(r.kind, 'comparison');
    assert.deepEqual(d.fetched, [
      'https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm',
      'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm',
    ]);
    assert.equal(r.comparison.kind, 'compared');
    assert.equal(r.comparison.sections['1A'].state, 'compared');
    assert.equal(r.comparison.sections['1A'].counts.reworded, 1);
    assert.equal(r.fromCache, false);
  });

  test('a second request uses the cached comparison without downloading', opts, async () => {
    const { createCompare } = await load();
    const d = deps({ ok: true, stale: false, result: { kind: 'pair', company, ticker: 'AAPL', current: cur, prior: pri, notes: [] } });
    const compare = createCompare(d);
    const first = await compare('AAPL', '2026-12-07');
    const second = await compare('AAPL', '2026-12-07');
    assert.equal(d.fetched.length, 2);
    assert.equal(second.fromCache, true);
    assert.deepEqual(second.comparison, first.comparison);
  });

  test('no pair: the Phase 1 message is passed through and nothing is downloaded (XOM successor case)', opts, async () => {
    const { createCompare } = await load();
    const message = 'Exxon Mobil Corp (XOM) took over from an earlier company in SEC filings in July 2026 ...';
    const d = deps({ ok: true, stale: false, result: { kind: 'no-pair', company, ticker: 'XOM', reason: 'successor-no-10k', message } });
    const r = await createCompare(d)('XOM', '2026-12-07');
    assert.equal(r.ok, true);
    assert.equal(r.kind, 'no-pair');
    assert.equal(r.result.message, message);
    assert.deepEqual(d.fetched, []);
  });

  test('lookup errors are passed through', opts, async () => {
    const { createCompare } = await load();
    const r = await createCompare(deps({ ok: false, message: 'The SEC website is busy right now.' }))('AAPL', '2026-12-07');
    assert.deepEqual(r, { ok: false, message: 'The SEC website is busy right now.' });
  });

  test('a download error becomes a plain-English message', opts, async () => {
    const { createCompare } = await load();
    const d = deps({ ok: true, stale: false, result: { kind: 'pair', company, ticker: 'AAPL', current: cur, prior: pri, notes: [] } });
    d.getDocument = async () => { throw new Error('boom'); };
    const r = await createCompare(d)('AAPL', '2026-12-07');
    assert.equal(r.ok, false);
    assert.match(r.message, /couldn’t download|couldn't download/);
  });
});
