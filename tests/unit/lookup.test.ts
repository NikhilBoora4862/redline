import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createLookup } from '../../extension/src/background/lookup.ts';
import type { JsonSource } from '../../extension/src/background/filings.ts';
import { SecError } from '../../extension/src/background/sec-client.ts';
import { assertPlainMessage } from '../support/cases.ts';

const TICKERS = 'https://www.sec.gov/files/company_tickers.json';

function source(docs: Record<string, unknown>, fail?: SecError): JsonSource {
  return {
    async getJson<T>(url: string) {
      if (fail) throw fail;
      if (!(url in docs)) throw new Error(`unexpected request ${url}`);
      return { data: docs[url] as T, stale: url.endsWith('stale.json'), fromCache: false };
    },
  };
}

describe('lookup', () => {
  test('rejects input that is not a ticker, without any request', async () => {
    const lookup = createLookup(source({}));
    const r = await lookup('<b>hi</b>', '2026-12-07');
    assert.equal(r.ok, false);
    if (!r.ok) assertPlainMessage(r.message, 'invalid');
  });

  test('unknown ticker gives a plain message', async () => {
    const lookup = createLookup(source({ [TICKERS]: { '0': { cik_str: 1, ticker: 'AAA', title: 'A' } } }));
    const r = await lookup('zzzz', '2026-12-07');
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.result.kind, 'no-pair');
      if (r.result.kind === 'no-pair') {
        assert.equal(r.result.reason, 'unknown-ticker');
        assert.match(r.result.message, /"ZZZZ"/);
      }
    }
  });

  test('SEC errors become a plain message', async () => {
    const lookup = createLookup(source({}, new SecError('network', 'Redline couldn\'t reach the SEC website. Check your internet connection and try again.')));
    const r = await lookup('AAPL', '2026-12-07');
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.message, /internet connection/);
  });

  test('a full lookup returns the pair', async () => {
    const lookup = createLookup(source({
      [TICKERS]: { '0': { cik_str: 42, ticker: 'TST', title: 'Test Co' } },
      'https://data.sec.gov/submissions/CIK0000000042.json': {
        cik: '42', name: 'TEST CO', filings: { files: [], recent: {
          accessionNumber: ['a-1', 'a-2'], form: ['10-K', '10-K'], filingDate: ['2026-02-01', '2025-02-01'],
          reportDate: ['2025-12-31', '2024-12-31'], primaryDocument: ['x.htm', 'y.htm'],
        } },
      },
    }));
    const r = await lookup('tst', '2026-12-07');
    assert.equal(r.ok, true);
    if (r.ok && r.result.kind === 'pair') {
      assert.equal(r.result.current.accession, 'a-1');
      assert.equal(r.result.prior.accession, 'a-2');
      assert.equal(r.stale, false);
    } else assert.fail('expected a pair');
  });
});
