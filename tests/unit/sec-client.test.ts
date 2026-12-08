import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryCache } from '../../extension/src/background/cache.ts';
import { SecClient, SecError, type Limiter } from '../../extension/src/background/sec-client.ts';

const URL_A = 'https://data.sec.gov/submissions/CIK0000320193.json';

interface Setup {
  client: SecClient;
  calls: { url: string; headers: Record<string, string>; redirect: RequestRedirect | undefined }[];
  sleeps: number[];
  limiterRuns: () => number;
  clock: { t: number };
  cache: MemoryCache;
}

function setup(responses: (() => Response | Promise<Response>)[], headers: Record<string, string> = {}): Setup {
  const calls: Setup['calls'] = [];
  const sleeps: number[] = [];
  const clock = { t: 1_000_000 };
  let runs = 0;
  const limiter: Limiter = { run: (task) => { runs += 1; return task(); } };
  const cache = new MemoryCache();
  const fetchFn = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), headers: { ...(init?.headers as Record<string, string>) }, redirect: init?.redirect });
    const next = responses.shift();
    if (!next) throw new Error('no more fake responses');
    return next();
  };
  const client = new SecClient({
    fetch: fetchFn,
    cache,
    limiter,
    headers,
    now: () => clock.t,
    sleep: async (ms) => { sleeps.push(ms); },
  });
  return { client, calls, sleeps, limiterRuns: () => runs, clock, cache };
}

const ok = (body: string) => () => new Response(body, { status: 200 });
const status = (code: number, h: Record<string, string> = {}) => () => new Response('', { status: code, headers: h });
const netFail = () => () => Promise.reject(new TypeError('Failed to fetch'));

describe('SecClient', () => {
  test('refuses any host other than www.sec.gov and data.sec.gov, without a request', async () => {
    const s = setup([ok('{}')]);
    for (const bad of ['https://example.com/x', 'http://data.sec.gov/x', 'https://sec.gov.evil.com/x', 'https://efts.sec.gov/x']) {
      await assert.rejects(s.client.getText(bad, 1000), /not allowed/);
    }
    assert.equal(s.calls.length, 0);
  });

  describe('redirects are refused (a redirect could lead to a host other than the two SEC hosts)', () => {
    const REDIRECT_MESSAGE = /^The SEC website sent Redline to a different address/;
    const opaqueRedirect = () => () => ({ type: 'opaqueredirect', status: 0, ok: false, redirected: false, headers: new Headers() }) as unknown as Response;
    const redirectedAnyway = () => () => {
      const res = new Response('{}', { status: 200 });
      Object.defineProperty(res, 'redirected', { value: true });
      Object.defineProperty(res, 'url', { value: 'https://example.com/elsewhere' });
      return res;
    };

    test("every request asks fetch not to follow redirects (redirect: 'manual')", async () => {
      const s = setup([ok('{}')]);
      await s.client.getText(URL_A, 1000);
      assert.equal(s.calls[0]!.redirect, 'manual');
    });

    for (const [name, response] of [
      ['a 301 answer pointing to another host', status(301, { Location: 'https://example.com/x' })],
      ['a 302 answer pointing to an SEC host', status(302, { Location: 'https://www.sec.gov/other' })],
      ["Chrome's opaque redirect answer (status 0)", opaqueRedirect()],
      ['an answer that was redirected anyway', redirectedAnyway()],
    ] as const) {
      test(`${name}: plain-English error, no retry, nothing cached`, async () => {
        const s = setup([response, ok('{}')]);
        await assert.rejects(s.client.getText(URL_A, 1000), (err: unknown) => {
          assert.ok(err instanceof SecError);
          assert.equal(err.kind, 'redirect');
          assert.match(err.message, REDIRECT_MESSAGE);
          assert.doesNotMatch(err.message, /https?:|example\.com/);
          return true;
        });
        assert.equal(s.calls.length, 1);
        assert.equal(await s.cache.get(URL_A), undefined);
      });
    }

    test('with an old cached copy, a redirect falls back to it (marked stale), like other errors', async () => {
      const s = setup([ok('one'), status(301, { Location: 'https://example.com/x' })]);
      await s.client.getText(URL_A, 60_000);
      s.clock.t += 61_000;
      const r = await s.client.getText(URL_A, 60_000);
      assert.equal(r.body, 'one');
      assert.equal(r.stale, true);
    });
  });

  test('sends the configured headers and goes through the rate limiter', async () => {
    const s = setup([ok('{"a":1}')], { 'User-Agent': 'Redline research test@example.com' });
    const r = await s.client.getJson<{ a: number }>(URL_A, 1000);
    assert.equal(r.data.a, 1);
    assert.equal(s.calls[0]!.headers['User-Agent'], 'Redline research test@example.com');
    assert.equal(s.limiterRuns(), 1);
    assert.equal(s.client.requestCount, 1);
  });

  test('a fresh cached copy is used without a request', async () => {
    const s = setup([ok('one')]);
    await s.client.getText(URL_A, 60_000);
    s.clock.t += 59_000;
    const r = await s.client.getText(URL_A, 60_000);
    assert.equal(r.body, 'one');
    assert.equal(r.fromCache, true);
    assert.equal(s.calls.length, 1);
  });

  test('an expired cached copy is fetched again', async () => {
    const s = setup([ok('one'), ok('two')]);
    await s.client.getText(URL_A, 60_000);
    s.clock.t += 61_000;
    assert.equal((await s.client.getText(URL_A, 60_000)).body, 'two');
    assert.equal(s.calls.length, 2);
  });

  test('a never-expiring entry (filings) is never fetched again', async () => {
    const s = setup([ok('filing')]);
    await s.client.getText(URL_A, Infinity);
    s.clock.t += 10 * 365 * 24 * 3600 * 1000;
    assert.equal((await s.client.getText(URL_A, Infinity)).body, 'filing');
    assert.equal(s.calls.length, 1);
  });

  test('retries after 429 using Retry-After, then succeeds', async () => {
    const s = setup([status(429, { 'Retry-After': '3' }), ok('fine')]);
    assert.equal((await s.client.getText(URL_A, 1000)).body, 'fine');
    assert.deepEqual(s.sleeps, [3000]);
    assert.equal(s.limiterRuns(), 2);
  });

  test('retries after 503 with a default wait', async () => {
    const s = setup([status(503), ok('fine')]);
    assert.equal((await s.client.getText(URL_A, 1000)).body, 'fine');
    assert.equal(s.sleeps.length, 1);
  });

  test('gives up after 2 retries with a plain-English error', async () => {
    const s = setup([status(429), status(429), status(429)]);
    await assert.rejects(s.client.getText(URL_A, 1000), (e: unknown) => e instanceof SecError && e.kind === 'busy' && /try again/i.test(e.message));
    assert.equal(s.calls.length, 3);
  });

  test('403 is reported as blocked, without retrying', async () => {
    const s = setup([status(403)]);
    await assert.rejects(s.client.getText(URL_A, 1000), (e: unknown) => e instanceof SecError && e.kind === 'blocked');
    assert.equal(s.calls.length, 1);
  });

  test('404 is reported as not found', async () => {
    const s = setup([status(404)]);
    await assert.rejects(s.client.getText(URL_A, 1000), (e: unknown) => e instanceof SecError && e.kind === 'not-found');
  });

  test('network failure with no cached copy gives a plain-English error', async () => {
    const s = setup([netFail()]);
    await assert.rejects(s.client.getText(URL_A, 1000), (e: unknown) => e instanceof SecError && e.kind === 'network' && /internet connection/.test(e.message));
  });

  test('network failure falls back to an expired cached copy, marked stale', async () => {
    const s = setup([ok('old copy'), netFail()]);
    await s.client.getText(URL_A, 1000);
    s.clock.t += 5000;
    const r = await s.client.getText(URL_A, 1000);
    assert.equal(r.body, 'old copy');
    assert.equal(r.stale, true);
  });

  test('SEC errors also fall back to an expired cached copy', async () => {
    const s = setup([ok('old copy'), status(403)]);
    await s.client.getText(URL_A, 1000);
    s.clock.t += 5000;
    assert.equal((await s.client.getText(URL_A, 1000)).stale, true);
  });

  test('bad JSON is reported, not thrown raw', async () => {
    const s = setup([ok('<html>not json</html>')]);
    await assert.rejects(s.client.getJson(URL_A, 1000), (e: unknown) => e instanceof SecError && e.kind === 'bad-data');
  });

  test('a custom reader turns the response into text, and its result is what gets cached', async () => {
    const bytes = new Uint8Array([0x63, 0x61, 0x66, 0xe9]); // "café" in windows-1252, not valid UTF-8
    const s = setup([() => new Response(bytes, { status: 200, headers: { 'Content-Type': 'text/html' } })]);
    const seen: (string | null)[] = [];
    const read = async (res: Response) => {
      seen.push(res.headers.get('content-type'));
      return new TextDecoder('windows-1252').decode(await res.arrayBuffer());
    };
    const url = 'https://www.sec.gov/Archives/edgar/data/1/000000000000000001/doc.htm';
    const r = await s.client.getText(url, Infinity, read);
    assert.equal(r.body, 'café');
    assert.deepEqual(seen, ['text/html']);
    const again = await s.client.getText(url, Infinity, read);
    assert.equal(again.body, 'café');
    assert.equal(again.fromCache, true);
    assert.equal(s.calls.length, 1);
  });
});
