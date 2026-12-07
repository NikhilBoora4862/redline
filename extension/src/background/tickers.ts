/** Ticker -> CIK, from the SEC's ticker file (www.sec.gov/files/company_tickers.json). */
import { CACHE_TTL_MS, TICKER_FILE_URL } from '../shared/config.ts';
import type { JsonSource } from './filings.ts';

export interface TickerEntry {
  cik: number;
  ticker: string;
  title: string;
}

export type TickerTable = Map<string, TickerEntry>;

type RawTickerFile = Record<string, { cik_str: number; ticker: string; title: string }>;

/**
 * Clean up what the user typed into the SEC's ticker form.
 * The SEC writes share classes with a dash (BRK-B); people often type BRK.B, BRK/B or BRK B.
 * Returns null for anything that isn't a plausible ticker.
 */
export function normalizeTicker(input: string): string | null {
  const t = input.trim().toUpperCase().replace(/[./ ]+/g, '-');
  if (!/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(t) || t.length > 10) return null;
  return t;
}

export function buildTickerTable(raw: RawTickerFile): TickerTable {
  const table: TickerTable = new Map();
  for (const row of Object.values(raw)) {
    const key = row.ticker.toUpperCase();
    if (!table.has(key)) table.set(key, { cik: Number(row.cik_str), ticker: key, title: row.title });
  }
  return table;
}

export async function loadTickerTable(src: JsonSource): Promise<{ table: TickerTable; stale: boolean }> {
  const r = await src.getJson<RawTickerFile>(TICKER_FILE_URL, CACHE_TTL_MS.tickerFile);
  return { table: buildTickerTable(r.data), stale: r.stale };
}
