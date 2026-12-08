/**
 * CLAUDE.md network rule: Redline contacts only www.sec.gov and data.sec.gov (the Redline Index is added in Phase 5).
 *
 * Three checks, each of which fails if Redline could request any other host:
 *   1. the allowed host list is exactly the two SEC hosts;
 *   2. the only place that can send a request is sec-client.ts (which refuses other hosts), in both
 *      extension/src and the built extension/dist (vendored code is checked in build.test.ts);
 *   3. end to end: the real service worker module, with a recording fetch, runs lookups and comparisons
 *      (including SEC data with hostile file names) and every request it makes is https on an allowed host.
 */
import 'fake-indexeddb/auto';
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { ALLOWED_HOSTS } from '../../extension/src/shared/config.ts';

const ALLOWED = ['data.sec.gov', 'www.sec.gov'];
const EXT = join(import.meta.dirname, '..', '..', 'extension');

describe('network hosts: allowed list', () => {
  test('ALLOWED_HOSTS is exactly www.sec.gov and data.sec.gov', () => {
    assert.deepEqual([...ALLOWED_HOSTS].sort(), ALLOWED);
  });
});

describe('network hosts: only the SEC client can send a request', () => {
  const NETWORK_API = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|new\s+Image\s*\(|\bimport\s*\(\s*['"`]https?:/;
  function* files(dir: string, ext: RegExp): Generator<string> {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) {
        if (name !== 'vendor') yield* files(p, ext);
      } else if (ext.test(name)) yield p;
    }
  }
  const check = (dir: string, ext: RegExp, clientFile: string) => {
    const offenders: string[] = [];
    for (const file of files(dir, ext)) {
      if (relative(dir, file).split(sep).join('/') === clientFile) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => { if (NETWORK_API.test(line)) offenders.push(`${relative(EXT, file)}:${i + 1}: ${line.trim()}`); });
    }
    assert.deepEqual(offenders, [], 'network calls outside the SEC client');
  };

  test('extension/src: no network call outside background/sec-client.ts', () => {
    check(join(EXT, 'src'), /\.(ts|html)$/, 'background/sec-client.ts');
  });

  test('extension/dist (if built): no network call outside background/sec-client.js', (t) => {
    const dist = join(EXT, 'dist');
    if (!existsSync(dist)) return t.skip('extension/dist not built');
    check(dist, /\.(js|html)$/, 'background/sec-client.js');
  });
});

describe('network hosts: end to end through the service worker', () => {
  type Listener = (msg: unknown, sender: { id: string }, send: (r: any) => void) => boolean;
  let listener: Listener;
  const requested: string[] = [];

  const tickers = {
    '0': { cik_str: 42, ticker: 'TST', title: 'Test Co' },
    '1': { cik_str: 43, ticker: 'EVL', title: 'Hostile Data Co' },
    '2': { cik_str: 44, ticker: 'OLD', title: 'Older Page Co' },
  };
  const recent = (primaryDocument: string[], extra: Partial<Record<string, string[]>> = {}) => ({
    accessionNumber: ['0000000042-26-000001', '0000000042-25-000001'],
    form: ['10-K', '10-K'],
    filingDate: ['2026-02-01', '2025-02-01'],
    reportDate: ['2025-12-31', '2024-12-31'],
    primaryDocument,
    ...extra,
  });
  const doc = (risk: string) =>
    `<html><body><p>Item 1A. Risk Factors</p><p>${risk}</p><p>Item 1C. Cybersecurity</p><p>Hackers frequently attempt to breach our networks and steal customer records.</p>` +
    '<p>Item 3. Legal Proceedings</p><p>A shareholder lawsuit filed in Delaware alleges that the directors breached their duties.</p>' +
    '<p>Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations</p><p>Net sales increased because customers bought more laptops and phones.</p>' +
    '<p>Item 8. Financial Statements and Supplementary Data</p><p>The statements follow on the next pages of this report.</p></body></html>';

  const json: Record<string, unknown> = {
    'https://www.sec.gov/files/company_tickers.json': tickers,
    'https://data.sec.gov/submissions/CIK0000000042.json': { cik: '42', name: 'TEST CO', filings: { files: [], recent: recent(['tst-2025.htm', 'tst-2024.htm']) } },
    // SEC data is not trusted to name a host: absolute, protocol-relative and userinfo-style file names.
    'https://data.sec.gov/submissions/CIK0000000043.json': {
      cik: '43', name: 'HOSTILE DATA CO',
      filings: { files: [], recent: recent(['https://evil.example/a.htm', '//evil.example@evil.example/b.htm']) },
    },
    // Prior-year 10-K only in an older page whose name tries to point elsewhere.
    'https://data.sec.gov/submissions/CIK0000000044.json': {
      cik: '44', name: 'OLDER PAGE CO',
      filings: {
        files: [{ name: '//evil.example/page.json', filingCount: 1, filingFrom: '2024-06-01', filingTo: '2025-06-01' }],
        recent: { accessionNumber: ['0000000044-26-000001'], form: ['10-K'], filingDate: ['2026-02-01'], reportDate: ['2025-12-31'], primaryDocument: ['old-2025.htm'] },
      },
    },
  };

  before(async () => {
    (globalThis as any).chrome = {
      runtime: { id: 'redline-test', onMessage: { addListener: (l: Listener) => { listener = l; } } },
    };
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      requested.push(url);
      if (url in json) return new Response(JSON.stringify(json[url]), { status: 200, headers: { 'content-type': 'application/json' } });
      if (url.includes('/Archives/')) {
        const current = /2026|-26-|26000001|a\.htm|old-2025/.test(url);
        return new Response(doc(current ? 'Our suppliers in Asia and India manufacture many components.' : 'Our suppliers in Asia manufacture most components.'),
          { status: 200, headers: { 'content-type': 'text/html' } });
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;
    await import('../../extension/src/background/service-worker.ts');
    assert.ok(listener, 'service worker registered a message listener');
  });

  const send = (msg: unknown) => new Promise<any>((resolve) => { listener(msg, { id: 'redline-test' }, resolve); });
  const assertAllAllowed = () => {
    assert.ok(requested.length > 0, 'the run made requests');
    for (const url of requested) {
      const u = new URL(url);
      assert.equal(u.protocol, 'https:', url);
      assert.ok(ALLOWED.includes(u.hostname), `requested a host other than the two SEC hosts: ${url}`);
    }
  };

  test('compare for a normal filing pair requests only SEC hosts', async () => {
    const r = await send({ type: 'compare', ticker: 'TST' });
    assert.equal(r.ok, true);
    assert.equal(r.kind, 'comparison');
    assert.ok(requested.some((u) => u.startsWith('https://www.sec.gov/Archives/edgar/data/42/')), 'documents were downloaded');
    assertAllAllowed();
  });

  test('hostile file names in SEC data stay on SEC hosts', async () => {
    await send({ type: 'compare', ticker: 'EVL' });
    await send({ type: 'lookup', ticker: 'OLD' });
    assert.ok(requested.some((u) => u.includes('evil.example')), 'the hostile names reached the network layer');
    assertAllAllowed();
  });

  test('lookup of an unknown ticker requests only SEC hosts', async () => {
    const r = await send({ type: 'lookup', ticker: 'ZZZZ' });
    assert.equal(r.ok, true);
    assertAllAllowed();
  });
});
