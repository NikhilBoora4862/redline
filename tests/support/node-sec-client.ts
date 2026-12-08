import { MemoryCache } from '../../extension/src/background/cache.ts';
import { RateLimiter } from '../../extension/src/background/rate-limiter.ts';
import { SecClient } from '../../extension/src/background/sec-client.ts';
import { SEC_REQUEST_SPACING_MS, SEC_USER_AGENT } from '../../extension/src/shared/config.ts';

/**
 * A SecClient for Node (live tests and scripts). Same rate limiter and retry rules
 * as the extension. Node can set User-Agent directly, so no header rule is needed here.
 * Records the time of every real request so tests can check the rate limit.
 */
export function createNodeSecClient(): { client: SecClient; requestTimes: number[] } {
  const requestTimes: number[] = [];
  const timedFetch: typeof fetch = (input, init) => {
    requestTimes.push(performance.now());
    return fetch(input, init);
  };
  const client = new SecClient({
    fetch: timedFetch,
    cache: new MemoryCache(),
    limiter: new RateLimiter(SEC_REQUEST_SPACING_MS),
    headers: { 'User-Agent': SEC_USER_AGENT },
  });
  return { client, requestTimes };
}
