/**
 * The only way Redline talks to the SEC. Every request:
 *   1. must be to an allowed host (www.sec.gov or data.sec.gov),
 *   2. is served from the cache when a fresh copy exists,
 *   3. otherwise waits its turn in the 2-per-second rate limiter,
 *   4. is retried a couple of times if the SEC says it is busy,
 *   4b. never follows a redirect, which could lead to another host (refused with a plain-English error),
 *   5. falls back to an old cached copy (marked stale) if the SEC can't be reached.
 *
 * In Chrome the User-Agent header is added by the declarativeNetRequest rule,
 * because Chrome ignores a User-Agent set in fetch(). In Node it is passed in `headers`.
 */
import type { Cache } from './cache.ts';
import { ALLOWED_HOSTS, SEC_DEFAULT_RETRY_MS, SEC_MAX_RETRIES, SEC_MAX_RETRY_MS } from '../shared/config.ts';

export interface Limiter {
  run<T>(task: () => Promise<T>): Promise<T>;
}

export type SecErrorKind = 'network' | 'blocked' | 'busy' | 'not-found' | 'http' | 'bad-data' | 'redirect';

export class SecError extends Error {
  readonly kind: SecErrorKind;
  readonly status: number | undefined;
  constructor(kind: SecErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'SecError';
    this.kind = kind;
    this.status = status;
  }
}

const TEXT = {
  network: "Redline couldn't reach the SEC website. Check your internet connection and try again.",
  blocked: 'The SEC website turned down the request. This can happen when a network sends too many requests. Wait about 10 minutes and try again.',
  busy: 'The SEC website is busy right now. Try again in a few minutes.',
  notFound: "The SEC website doesn't have this record.",
  http: (status: number) => `The SEC website returned an error (code ${status}). Try again in a few minutes.`,
  badData: 'The SEC website sent data Redline couldn\'t read. Try again in a few minutes.',
  redirect: 'The SEC website sent Redline to a different address, so Redline stopped to keep its requests on SEC.gov. Try again later.',
};

export interface SecClientOptions {
  cache: Cache;
  limiter: Limiter;
  fetch?: typeof fetch;
  headers?: Record<string, string>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface TextResult {
  body: string;
  fromCache: boolean;
  /** True when the SEC couldn't be reached and an expired cached copy was used. */
  stale: boolean;
}

export interface JsonResult<T> {
  data: T;
  fromCache: boolean;
  stale: boolean;
}

export function assertAllowedUrl(url: string): void {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`URL not allowed: ${url}`);
  }
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.includes(u.hostname)) {
    throw new Error(`URL not allowed (only https on ${ALLOWED_HOSTS.join(', ')}): ${url}`);
  }
}

export class SecClient {
  readonly #cache: Cache;
  readonly #limiter: Limiter;
  readonly #fetch: typeof fetch;
  readonly #headers: Record<string, string>;
  readonly #now: () => number;
  readonly #sleep: (ms: number) => Promise<void>;
  /** Number of real network requests made (cache hits not counted). */
  requestCount = 0;

  constructor(opts: SecClientOptions) {
    this.#cache = opts.cache;
    this.#limiter = opts.limiter;
    this.#fetch = opts.fetch ?? ((input, init) => fetch(input, init));
    this.#headers = opts.headers ?? {};
    this.#now = opts.now ?? (() => Date.now());
    this.#sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /**
   * read turns a successful response into text; the default is res.text(). Filing documents pass a reader that
   * decodes the raw bytes with decodeFiling, so the extension reads them exactly as the tests do.
   */
  async getText(url: string, ttlMs: number, read: (res: Response) => Promise<string> = (res) => res.text()): Promise<TextResult> {
    assertAllowedUrl(url);
    const cached = await this.#cache.get(url).catch(() => undefined);
    if (cached && this.#now() - cached.fetchedAt < ttlMs) {
      return { body: cached.body, fromCache: true, stale: false };
    }
    try {
      const body = await this.#fetchWithRetry(url, read);
      await this.#cache.put({ key: url, body, fetchedAt: this.#now() }).catch(() => undefined);
      return { body, fromCache: false, stale: false };
    } catch (err) {
      // A missing record is a real answer, not an outage: don't hide it behind an old copy.
      if (cached && !(err instanceof SecError && err.kind === 'not-found')) {
        return { body: cached.body, fromCache: true, stale: true };
      }
      throw err;
    }
  }

  async getJson<T>(url: string, ttlMs: number): Promise<JsonResult<T>> {
    const r = await this.getText(url, ttlMs);
    try {
      return { data: JSON.parse(r.body) as T, fromCache: r.fromCache, stale: r.stale };
    } catch {
      throw new SecError('bad-data', TEXT.badData);
    }
  }

  async #fetchWithRetry(url: string, read: (res: Response) => Promise<string>): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      const res = await this.#limiter.run(async () => {
        this.requestCount += 1;
        try {
          return await this.#fetch(url, { headers: this.#headers, redirect: 'manual' });
        } catch {
          throw new SecError('network', TEXT.network);
        }
      });
      // redirect: 'manual' gives Chrome's opaque redirect (status 0) or, in Node, the 3xx answer itself.
      if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400) || res.redirected) {
        throw new SecError('redirect', TEXT.redirect, res.status);
      }
      if (res.ok) {
        try {
          return await read(res);
        } catch {
          throw new SecError('network', TEXT.network);
        }
      }
      const s = res.status;
      if (s === 403) throw new SecError('blocked', TEXT.blocked, s);
      if (s === 404) throw new SecError('not-found', TEXT.notFound, s);
      const retryable = s === 429 || s >= 500;
      if (!retryable) throw new SecError('http', TEXT.http(s), s);
      if (attempt >= SEC_MAX_RETRIES) throw new SecError('busy', TEXT.busy, s);
      await this.#sleep(retryDelay(res.headers.get('Retry-After')));
    }
  }
}

function retryDelay(header: string | null): number {
  const seconds = header === null ? NaN : Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, SEC_MAX_RETRY_MS);
  return SEC_DEFAULT_RETRY_MS;
}
