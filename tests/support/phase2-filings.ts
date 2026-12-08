/**
 * Phase 2 test filings: listed (with sha256) in tests/fixtures/phase2/filings.json,
 * downloaded at test time into the gitignored .cache/filings folder.
 * Same rules as the extension: SEC hosts only, 2 requests per second, project User-Agent,
 * and every filing is cached so it is downloaded once.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RateLimiter } from '../../extension/src/background/rate-limiter.ts';
import { assertAllowedUrl } from '../../extension/src/background/sec-client.ts';
import { SEC_REQUEST_SPACING_MS, SEC_USER_AGENT } from '../../extension/src/shared/config.ts';

export interface Phase2Filing {
  id: string;
  ticker: string;
  company: string;
  cik: number;
  accession: string;
  primaryDocument: string;
  url: string;
  reportDate: string;
  filingDate: string;
  format: 'inline-xbrl' | 'old-html';
  bytes: number;
  sha256: string;
  why: string;
}

const ROOT = join(import.meta.dirname, '..', '..');
export const FILINGS_MANIFEST = join(ROOT, 'tests', 'fixtures', 'phase2', 'filings.json');
export const FILINGS_CACHE = join(ROOT, '.cache', 'filings');

export function loadPhase2Filings(): Phase2Filing[] {
  return (JSON.parse(readFileSync(FILINGS_MANIFEST, 'utf8')) as { filings: Phase2Filing[] }).filings;
}

export function cachedPath(f: Phase2Filing): string {
  return join(FILINGS_CACHE, `${f.accession}_${f.primaryDocument}`);
}

function sha256(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** True when the cached copy exists and matches the manifest checksum. */
export function isCachedAndValid(f: Phase2Filing): boolean {
  const p = cachedPath(f);
  return existsSync(p) && sha256(readFileSync(p)) === f.sha256;
}

/** Download any missing or damaged filings. Returns how many were downloaded. */
export async function ensurePhase2Filings(log: (msg: string) => void = () => {}): Promise<number> {
  mkdirSync(FILINGS_CACHE, { recursive: true });
  const limiter = new RateLimiter(SEC_REQUEST_SPACING_MS);
  let downloaded = 0;
  for (const f of loadPhase2Filings()) {
    if (isCachedAndValid(f)) continue;
    assertAllowedUrl(f.url);
    const res = await limiter.run(() => fetch(f.url, { headers: { 'User-Agent': SEC_USER_AGENT } }));
    if (!res.ok) throw new Error(`${f.id}: SEC returned ${res.status} for ${f.url}`);
    const data = new Uint8Array(await res.arrayBuffer());
    const got = sha256(data);
    if (got !== f.sha256) throw new Error(`${f.id}: checksum mismatch (expected ${f.sha256}, got ${got}). The SEC copy changed or the download was damaged.`);
    writeFileSync(cachedPath(f), data);
    downloaded += 1;
    log(`downloaded ${f.id} (${(data.length / 1e6).toFixed(1)} MB)`);
  }
  return downloaded;
}
