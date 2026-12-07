import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTickerTable, normalizeTicker } from '../../extension/src/background/tickers.ts';

describe('normalizeTicker', () => {
  const ok: [string, string][] = [
    ['AAPL', 'AAPL'],
    ['aapl', 'AAPL'],
    ['  goog ', 'GOOG'],
    ['BRK.B', 'BRK-B'],
    ['brk.b', 'BRK-B'],
    ['BRK/B', 'BRK-B'],
    ['BRK B', 'BRK-B'],
    ['BRK-B', 'BRK-B'],
  ];
  for (const [input, want] of ok) test(`${JSON.stringify(input)} -> ${want}`, () => assert.equal(normalizeTicker(input), want));

  for (const bad of ['', '   ', 'AAPL!', 'ABCDEFGHIJK', '<script>', '.', '-B']) {
    test(`${JSON.stringify(bad)} is rejected`, () => assert.equal(normalizeTicker(bad), null));
  }
});

describe('buildTickerTable', () => {
  // Same shape as https://www.sec.gov/files/company_tickers.json
  const raw = {
    '0': { cik_str: 1652044, ticker: 'GOOGL', title: 'Alphabet Inc.' },
    '1': { cik_str: 1652044, ticker: 'GOOG', title: 'Alphabet Inc.' },
    '2': { cik_str: 1067983, ticker: 'BRK-B', title: 'BERKSHIRE HATHAWAY INC' },
    '3': { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' },
  };

  test('both share classes map to the same company', () => {
    const t = buildTickerTable(raw);
    assert.equal(t.get('GOOG')?.cik, 1652044);
    assert.equal(t.get('GOOGL')?.cik, 1652044);
  });

  test('class tickers are stored in SEC form', () => {
    const t = buildTickerTable(raw);
    assert.equal(t.get(normalizeTicker('brk.b')!)?.cik, 1067983);
  });

  test('unknown ticker is undefined', () => {
    assert.equal(buildTickerTable(raw).get('ZZZZ'), undefined);
  });
});
