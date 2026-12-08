/**
 * Service worker: the only part of Redline that talks to the SEC.
 *   - The popup sends { type: 'lookup', ticker } and gets a LookupResponse.
 *   - The side panel sends { type: 'compare', ticker } and gets a CompareResponse.
 */
import { decodeFiling } from '../engine/decode.ts';
import { CACHE_TTL_MS, SEC_REQUEST_SPACING_MS } from '../shared/config.ts';
import type { CompareRequest, CompareResponse, LookupRequest, LookupResponse } from '../shared/types.ts';
import { IndexedDbCache } from './cache.ts';
import { createCompare } from './compare-service.ts';
import { createLookup } from './lookup.ts';
import { RateLimiter } from './rate-limiter.ts';
import { SecClient } from './sec-client.ts';

// One cache, client and rate limiter for the whole extension, so the 2-per-second limit is global.
const cache = new IndexedDbCache();
const client = new SecClient({ cache, limiter: new RateLimiter(SEC_REQUEST_SPACING_MS) });
const lookup = createLookup(client);
/** Filing documents are decoded from their raw bytes exactly as in the tests (decode.ts). */
const readFiling = async (res: Response) => decodeFiling(new Uint8Array(await res.arrayBuffer()), res.headers.get('content-type'));
const compare = createCompare({
  lookup,
  cache,
  getDocument: (url) => client.getText(url, CACHE_TTL_MS.filingDocument, readFiling),
});

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isRequest<T extends { type: string; ticker: string }>(msg: unknown, type: T['type']): msg is T {
  return typeof msg === 'object' && msg !== null && (msg as T).type === type && typeof (msg as T).ticker === 'string';
}

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse: (r: LookupResponse | CompareResponse) => void) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (isRequest<LookupRequest>(msg, 'lookup')) {
    void lookup(msg.ticker, today()).then(sendResponse);
    return true; // keep the channel open for the async answer
  }
  if (isRequest<CompareRequest>(msg, 'compare')) {
    void compare(msg.ticker, today()).then(sendResponse, (err: unknown) => {
      console.error('Redline comparison failed', err);
      sendResponse({ ok: false, message: 'Something went wrong inside Redline while comparing the reports. Try again.' });
    });
    return true;
  }
  return false;
});
