import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchPriorYear } from '../../extension/src/background/match.ts';
import type { Filing, FilingHistory } from '../../extension/src/shared/types.ts';
import { LIVE_TEST_AS_OF } from '../config.ts';
import { checkCase, historyFixturePath, loadExpectedCases } from '../support/cases.ts';

describe('prior-year match on saved real SEC data (20 test tickers)', () => {
  for (const c of loadExpectedCases()) {
    test(`${c.ticker}: ${c.why}`, () => {
      const history = JSON.parse(readFileSync(historyFixturePath(c.ticker), 'utf8')) as FilingHistory;
      checkCase(c, matchPriorYear(history, { ticker: c.ticker, asOf: LIVE_TEST_AS_OF }));
    });
  }

  test("TSLA's amendment note names both amendment dates", () => {
    const history = JSON.parse(readFileSync(historyFixturePath('TSLA'), 'utf8')) as FilingHistory;
    const r = matchPriorYear(history, { ticker: 'TSLA', asOf: LIVE_TEST_AS_OF });
    assert.equal(r.kind, 'pair');
    if (r.kind !== 'pair') return;
    const note = r.notes.find((n) => n.code === 'amended');
    assert.ok(note);
    assert.match(note.text, /April 30, 2025/);
    assert.match(note.text, /April 30, 2026/);
  });

  test("FERG's transition note gives the transition report's end date", () => {
    const history = JSON.parse(readFileSync(historyFixturePath('FERG'), 'utf8')) as FilingHistory;
    const r = matchPriorYear(history, { ticker: 'FERG', asOf: LIVE_TEST_AS_OF });
    assert.equal(r.kind, 'pair');
    if (r.kind !== 'pair') return;
    assert.match(r.notes[0]!.text, /December 31, 2025/);
  });
});

// ---- Synthetic edge cases ----------------------------------------------------

let n = 0;
function f(form: string, filingDate: string, reportDate: string): Filing {
  n += 1;
  return { form, filingDate, reportDate, accession: `0000000000-00-${String(n).padStart(6, '0')}`, primaryDocument: 'doc.htm' };
}
function hist(filings: Filing[], complete = true): FilingHistory {
  return { company: { cik: 1, name: 'EXAMPLE HOLDINGS INC' }, filings, complete, stale: false };
}
const AS_OF = '2026-12-07';

describe('prior-year match edge cases', () => {
  test('ignores filings dated after the as-of date', () => {
    const later = f('10-K', '2027-02-10', '2026-12-31');
    const cur = f('10-K', '2026-02-10', '2025-12-31');
    const pri = f('10-K', '2025-02-10', '2024-12-31');
    const r = matchPriorYear(hist([later, cur, pri]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'pair');
    if (r.kind === 'pair') {
      assert.equal(r.current.accession, cur.accession);
      assert.equal(r.prior.accession, pri.accession);
    }
  });

  test('an amendment filed after the as-of date gives no note', () => {
    const cur = f('10-K', '2026-02-10', '2025-12-31');
    const pri = f('10-K', '2025-02-10', '2024-12-31');
    const amend = f('10-K/A', '2026-12-20', '2025-12-31');
    const r = matchPriorYear(hist([amend, cur, pri]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'pair');
    if (r.kind === 'pair') assert.deepEqual(r.notes, []);
  });

  test('never uses a 10-K/A as either half of the pair', () => {
    const amendCur = f('10-K/A', '2026-04-30', '2025-12-31');
    const cur = f('10-K', '2026-02-10', '2025-12-31');
    const amendPri = f('10-K/A', '2025-04-30', '2024-12-31');
    const pri = f('10-K', '2025-02-10', '2024-12-31');
    const r = matchPriorYear(hist([amendCur, cur, amendPri, pri]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'pair');
    if (r.kind === 'pair') {
      assert.equal(r.current.accession, cur.accession);
      assert.equal(r.prior.accession, pri.accession);
      assert.deepEqual(r.notes.map((x) => x.code), ['amended']);
    }
  });

  test('two originals for the same year: the earliest filed wins', () => {
    const cur = f('10-K', '2026-02-10', '2025-12-31');
    const priFirst = f('10-K', '2025-02-10', '2024-12-31');
    const priRefiled = f('10-K', '2025-03-01', '2024-12-31');
    const r = matchPriorYear(hist([cur, priRefiled, priFirst]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'pair');
    if (r.kind === 'pair') assert.equal(r.prior.accession, priFirst.accession);
  });

  test('a 53-week year (371 days) still matches', () => {
    const cur = f('10-K', '2026-03-01', '2026-01-31');
    const pri = f('10-K', '2025-03-01', '2025-01-25');
    const r = matchPriorYear(hist([cur, pri]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'pair');
  });

  test('a year-earlier report more than 381 days back is not a match', () => {
    const cur = f('10-K', '2026-03-01', '2026-01-31');
    const old = f('10-K', '2025-02-01', '2025-01-14');
    const r = matchPriorYear(hist([cur, old]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'no-pair');
    if (r.kind === 'no-pair') assert.equal(r.reason, 'missing-prior-year');
  });

  test('a skipped year gives a missing-prior-year message', () => {
    const cur = f('10-K', '2026-02-10', '2025-12-31');
    const old = f('10-K', '2024-02-10', '2023-12-31');
    const r = matchPriorYear(hist([cur, old]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'no-pair');
    if (r.kind === 'no-pair') {
      assert.equal(r.reason, 'missing-prior-year');
      assert.match(r.message, /December 31, 2023/);
    }
  });

  test('a fiscal-year change with a transition report between gives a clear message', () => {
    const fy = f('10-K', '2025-09-26', '2025-07-31');
    const kt = f('10-KT', '2026-02-27', '2025-12-31');
    const next = f('10-K', '2027-02-26', '2026-12-31');
    const r = matchPriorYear(hist([next, kt, fy]), { ticker: 'EX', asOf: '2027-03-01' });
    assert.equal(r.kind, 'no-pair');
    if (r.kind === 'no-pair') assert.equal(r.reason, 'fiscal-year-change');
  });

  test('a short year without a 10-KT is also treated as a fiscal-year change', () => {
    const cur = f('10-K', '2026-03-01', '2025-12-31');
    const earlier = f('10-K', '2025-09-01', '2025-06-30');
    const r = matchPriorYear(hist([cur, earlier]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'no-pair');
    if (r.kind === 'no-pair') assert.equal(r.reason, 'fiscal-year-change');
  });

  test('only one 10-K and the full history was checked', () => {
    const r = matchPriorYear(hist([f('10-K', '2026-03-02', '2025-12-31'), f('S-1', '2025-01-01', '')]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'no-pair');
    if (r.kind === 'no-pair') assert.equal(r.reason, 'only-one-10k');
  });

  test('only one 10-K found but part of the history was not loaded', () => {
    const r = matchPriorYear(hist([f('10-K', '2026-03-02', '2025-12-31')], false), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'no-pair');
    if (r.kind === 'no-pair') assert.equal(r.reason, 'prior-not-found');
  });

  test('a company that moved from 10-K to 20-F gets the 20-F message', () => {
    const r = matchPriorYear(hist([f('20-F', '2026-04-01', '2025-12-31'), f('10-K', '2025-03-01', '2024-12-31'), f('10-K', '2024-03-01', '2023-12-31')]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'no-pair');
    if (r.kind === 'no-pair') assert.equal(r.reason, 'files-20f');
  });

  test('a company that moved from 40-F to 10-K is matched on its 10-Ks', () => {
    const r = matchPriorYear(hist([f('10-K', '2026-02-11', '2025-12-31'), f('10-K', '2025-02-11', '2024-12-31'), f('40-F', '2024-02-13', '2023-12-31')]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'pair');
  });

  test('only 10-K/As and no original gives the no-10-K message', () => {
    const r = matchPriorYear(hist([f('10-K/A', '2026-04-01', '2025-12-31')]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'no-pair');
    if (r.kind === 'no-pair') assert.equal(r.reason, 'no-10k');
  });

  test('a company with an 8-K12B but no 10-K gets the successor message with the month', () => {
    const r = matchPriorYear(hist([f('8-K12B', '2026-07-01', '2026-07-01'), f('10-Q', '2026-11-01', '2026-09-30')]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'no-pair');
    if (r.kind === 'no-pair') {
      assert.equal(r.reason, 'successor-no-10k');
      assert.match(r.message, /July 2026/);
    }
  });

  test('an old pair gets a note saying how old it is', () => {
    const r = matchPriorYear(hist([f('10-K', '2024-03-01', '2023-12-31'), f('10-K', '2023-03-01', '2022-12-31')]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'pair');
    if (r.kind === 'pair') assert.deepEqual(r.notes.map((x) => x.code), ['old-report']);
  });

  test('a 10-K with no period of report is not used', () => {
    const r = matchPriorYear(hist([f('10-K', '2026-02-10', ''), f('10-K', '2025-02-10', '2024-12-31')]), { ticker: 'EX', asOf: AS_OF });
    assert.equal(r.kind, 'no-pair');
  });
});
