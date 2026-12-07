/**
 * One-off: save the filing histories the Phase 1 unit tests use, from live SEC data.
 * Rate-limited to 2 requests per second with the project User-Agent. Keeps only the
 * forms the matcher reads, so fixtures stay small. Filings after LIVE_TEST_AS_OF are dropped.
 *
 *   npm run capture-fixtures
 */
import { writeFileSync } from 'node:fs';
import { loadFilingHistory } from '../extension/src/background/filings.ts';
import { MATCH_FORMS } from '../extension/src/background/match.ts';
import { loadTickerTable, normalizeTicker } from '../extension/src/background/tickers.ts';
import { LIVE_TEST_AS_OF } from '../tests/config.ts';
import { historyFixturePath, loadExpectedCases } from '../tests/support/cases.ts';
import { createNodeSecClient } from '../tests/support/node-sec-client.ts';

const { client } = createNodeSecClient();
const { table } = await loadTickerTable(client);
for (const c of loadExpectedCases()) {
  const entry = table.get(normalizeTicker(c.ticker)!);
  if (!entry) throw new Error(`${c.ticker} is not in the SEC ticker file`);
  const h = await loadFilingHistory(client, entry.cik, LIVE_TEST_AS_OF);
  const trimmed = { ...h, stale: false, filings: h.filings.filter((f) => MATCH_FORMS.has(f.form)) };
  writeFileSync(historyFixturePath(c.ticker), JSON.stringify(trimmed, null, 1) + '\n');
  console.log(`${c.ticker.padEnd(6)} cik ${entry.cik}: ${trimmed.filings.length} filings kept, complete=${h.complete}`);
}
console.log(`${client.requestCount} SEC requests`);
