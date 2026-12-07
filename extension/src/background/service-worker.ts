/**
 * Service worker: the only part of Redline that talks to the SEC.
 * The popup sends { type: 'lookup', ticker } and gets a LookupResponse back.
 */
import { SEC_MIN_INTERVAL_MS } from '../shared/config.ts';
import type { LookupRequest, LookupResponse } from '../shared/types.ts';
import { IndexedDbCache } from './cache.ts';
import { createLookup } from './lookup.ts';
import { RateLimiter } from './rate-limiter.ts';
import { SecClient } from './sec-client.ts';

// One client and one rate limiter for the whole extension, so the 2-per-second limit is global.
const client = new SecClient({ cache: new IndexedDbCache(), limiter: new RateLimiter(SEC_MIN_INTERVAL_MS) });
const lookup = createLookup(client);

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isLookupRequest(msg: unknown): msg is LookupRequest {
  return typeof msg === 'object' && msg !== null && (msg as LookupRequest).type === 'lookup' && typeof (msg as LookupRequest).ticker === 'string';
}

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse: (r: LookupResponse) => void) => {
  if (sender.id !== chrome.runtime.id || !isLookupRequest(msg)) return false;
  void lookup(msg.ticker, today()).then(sendResponse);
  return true; // keep the channel open for the async answer
});
