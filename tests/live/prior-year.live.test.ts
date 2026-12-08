/**
 * Phase 1 acceptance test (PLAN.md): 20 test tickers return the correct filing pair,
 * including a smaller reporting company, a company with a 10-K/A and a 20-F filer
 * that gets a clear message.
 *
 * Uses the real SEC, at 2 requests per second with the project User-Agent.
 * Filings after LIVE_TEST_AS_OF are ignored so the expected answers stay valid.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLookup } from '../../extension/src/background/lookup.ts';
import { SEC_MIN_INTERVAL_MS } from '../../extension/src/shared/config.ts';
import { LIVE_TEST_AS_OF } from '../config.ts';
import { checkCase, loadExpectedCases } from '../support/cases.ts';
import { createNodeSecClient } from '../support/node-sec-client.ts';

test('Phase 1 acceptance: prior-year match for 20 tickers against live SEC data', async (t) => {
  const { client, requestTimes } = createNodeSecClient();
  const lookup = createLookup(client);
  const cases = loadExpectedCases();
  assert.equal(cases.length, 20);

  for (const c of cases) {
    await t.test(`${c.ticker}: ${c.why}`, async () => {
      const before = client.requestCount;
      const r = await lookup(c.ticker, LIVE_TEST_AS_OF);
      assert.equal(r.ok, true, r.ok ? '' : r.message);
      if (!r.ok) return;
      checkCase(c, r.result);
      t.diagnostic(`${c.ticker}: ${client.requestCount - before} SEC request(s)`);
    });
  }

  await t.test('never more than 2 SEC requests per second', () => {
    const gaps = requestTimes.slice(1).map((r, k) => r - requestTimes[k]!);
    t.diagnostic(`smallest gap between SEC requests: ${Math.min(...gaps).toFixed(3)} ms over ${gaps.length} gaps`);
    for (let k = 1; k < requestTimes.length; k++) {
      const gap = requestTimes[k]! - requestTimes[k - 1]!;
      // Measured with performance.now(), the same monotonic clock as the rate limiter; no tolerance below 500 ms.
      assert.ok(gap >= SEC_MIN_INTERVAL_MS, `requests ${k - 1} and ${k} were ${gap.toFixed(3)} ms apart`);
    }
    t.diagnostic(`${requestTimes.length} SEC requests in total`);
  });
});
