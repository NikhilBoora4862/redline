/** Ticker in, filing pair (or a plain-English reason) out. Used by the service worker and the live test. */
import { messages } from '../shared/messages.ts';
import type { LookupResponse } from '../shared/types.ts';
import { loadFilingHistory, type JsonSource } from './filings.ts';
import { matchPriorYear } from './match.ts';
import { SecError } from './sec-client.ts';
import { loadTickerTable, normalizeTicker } from './tickers.ts';

const UNEXPECTED =
  "Something went wrong inside Redline. Try again, and if it keeps happening, please report it on Redline's GitHub page.";

export function createLookup(src: JsonSource): (input: string, asOf: string) => Promise<LookupResponse> {
  return async function lookup(input, asOf) {
    const ticker = normalizeTicker(input);
    if (!ticker) return { ok: false, message: messages.invalidTicker() };
    try {
      const tickers = await loadTickerTable(src);
      const entry = tickers.table.get(ticker);
      if (!entry) {
        return {
          ok: true,
          stale: tickers.stale,
          result: { kind: 'no-pair', company: null, ticker, reason: 'unknown-ticker', message: messages.unknownTicker(ticker) },
        };
      }
      const history = await loadFilingHistory(src, entry.cik, asOf);
      return { ok: true, stale: tickers.stale || history.stale, result: matchPriorYear(history, { ticker, asOf }) };
    } catch (err) {
      if (err instanceof SecError) {
        if (err.kind === 'not-found') {
          return { ok: false, message: `The SEC has no filing history for ${ticker}. Redline can only compare companies that file yearly reports with the SEC.` };
        }
        return { ok: false, message: err.message };
      }
      console.error('Redline lookup failed', err);
      return { ok: false, message: UNEXPECTED };
    }
  };
}
