import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFilingHistory, parseColumns, type JsonSource } from '../../extension/src/background/filings.ts';

type Row = [form: string, filingDate: string, reportDate: string];

function block(rows: Row[]) {
  return {
    accessionNumber: rows.map((_, i) => `0000000001-00-${String(i).padStart(6, '0')}`),
    form: rows.map((r) => r[0]),
    filingDate: rows.map((r) => r[1]),
    reportDate: rows.map((r) => r[2]),
    primaryDocument: rows.map(() => 'doc.htm'),
  };
}

/** Fake SEC source: serves canned JSON by URL and records which URLs were asked for. */
function source(docs: Record<string, unknown>): JsonSource & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    async getJson<T>(url: string) {
      asked.push(url);
      if (!(url in docs)) throw new Error(`unexpected request ${url}`);
      return { data: docs[url] as T, stale: false, fromCache: false };
    },
  };
}

const MAIN = 'https://data.sec.gov/submissions/CIK0000000042.json';
const page = (n: number) => `https://data.sec.gov/submissions/CIK0000000042-submissions-00${n}.json`;
const AS_OF = '2026-12-07';

describe('parseColumns', () => {
  test('turns SEC column arrays into filings', () => {
    const fs = parseColumns(block([['10-K', '2026-02-01', '2025-12-31']]));
    assert.deepEqual(fs, [{ form: '10-K', filingDate: '2026-02-01', reportDate: '2025-12-31', accession: '0000000001-00-000000', primaryDocument: 'doc.htm' }]);
  });
});

describe('loadFilingHistory', () => {
  test('uses only the main file when it already reaches the prior year', async () => {
    const src = source({
      [MAIN]: { cik: '42', name: 'TEST CO', filings: {
        recent: block([['10-K', '2026-02-01', '2025-12-31'], ['10-K', '2025-02-01', '2024-12-31'], ['8-K', '2024-06-01', '']]),
        files: [{ name: 'CIK0000000042-submissions-001.json', filingCount: 10, filingFrom: '2001-01-01', filingTo: '2024-05-31' }],
      } },
    });
    const h = await loadFilingHistory(src, 42, AS_OF);
    assert.deepEqual(src.asked, [MAIN]);
    assert.equal(h.company.name, 'TEST CO');
    assert.equal(h.company.cik, 42);
    assert.equal(h.complete, false);
    assert.equal(h.filings.filter((f) => f.form === '10-K').length, 2);
  });

  test('heavy filer: loads older pages from the prior year onward and stops once the prior 10-K is found', async () => {
    // Main file covers only Dec 2025 onward. Pages are listed newest first, like the SEC does.
    const src = source({
      [MAIN]: { cik: '42', name: 'BIG BANK', filings: {
        recent: block([['10-K', '2026-02-13', '2025-12-31'], ['424B2', '2025-12-05', '']]),
        files: [
          { name: 'CIK0000000042-submissions-001.json', filingCount: 2000, filingFrom: '2025-03-01', filingTo: '2025-12-04' },
          { name: 'CIK0000000042-submissions-002.json', filingCount: 2000, filingFrom: '2025-02-01', filingTo: '2025-02-28' },
          { name: 'CIK0000000042-submissions-003.json', filingCount: 2000, filingFrom: '2024-12-10', filingTo: '2025-01-31' },
          { name: 'CIK0000000042-submissions-004.json', filingCount: 2000, filingFrom: '2024-01-01', filingTo: '2024-12-09' },
        ],
      } },
      [page(3)]: block([['424B2', '2025-01-15', '']]),
      [page(2)]: block([['10-K', '2025-02-14', '2024-12-31']]),
    });
    const h = await loadFilingHistory(src, 42, AS_OF);
    // Page 4 ends before 2024-12-15 (earliest possible prior period end); page 1 is not needed after the find.
    assert.deepEqual(src.asked, [MAIN, page(3), page(2)]);
    assert.equal(h.filings.filter((f) => f.form === '10-K').length, 2);
    assert.equal(h.complete, false);
  });

  test('only one 10-K: loads the older pages that matter and marks the history complete', async () => {
    const src = source({
      [MAIN]: { cik: '42', name: 'NEW CO', filings: {
        recent: block([['10-K', '2026-03-02', '2025-12-31'], ['S-1', '2025-09-11', '']]),
        files: [{ name: 'CIK0000000042-submissions-001.json', filingCount: 5, filingFrom: '2019-01-01', filingTo: '2025-09-10' }],
      } },
      [page(1)]: block([['D', '2019-01-01', '']]),
    });
    const h = await loadFilingHistory(src, 42, AS_OF);
    assert.deepEqual(src.asked, [MAIN, page(1)]);
    assert.equal(h.complete, true);
  });

  test('foreign filer: no older pages are needed', async () => {
    const src = source({
      [MAIN]: { cik: '42', name: 'FOREIGN CO', filings: {
        recent: block([['20-F', '2026-04-16', '2025-12-31'], ['6-K', '2026-01-01', '']]),
        files: [{ name: 'CIK0000000042-submissions-001.json', filingCount: 5, filingFrom: '2001-01-01', filingTo: '2025-12-31' }],
      } },
    });
    await loadFilingHistory(src, 42, AS_OF);
    assert.deepEqual(src.asked, [MAIN]);
  });

  test('filings after the as-of date are dropped and do not drive page loading', async () => {
    const src = source({
      [MAIN]: { cik: '42', name: 'TEST CO', filings: {
        recent: block([['10-K', '2027-02-01', '2026-12-31'], ['10-K', '2026-02-01', '2025-12-31'], ['10-K', '2025-02-01', '2024-12-31']]),
        files: [],
      } },
    });
    const h = await loadFilingHistory(src, 42, AS_OF);
    assert.ok(h.filings.every((f) => f.filingDate <= AS_OF));
    assert.equal(h.complete, true);
  });

  test('company name and stale flag come through', async () => {
    const src = source({ [MAIN]: { cik: '42', name: 'TEST CO', filings: { recent: block([]), files: [] } } });
    const h = await loadFilingHistory(src, 42, AS_OF);
    assert.equal(h.stale, false);
    assert.deepEqual(h.filings, []);
  });
});
