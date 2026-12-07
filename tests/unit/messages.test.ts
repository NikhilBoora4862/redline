import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { daysBetween, displayName, formatDate, formatMonthYear, messages } from '../../extension/src/shared/messages.ts';
import { assertPlainMessage } from '../support/cases.ts';

describe('company names', () => {
  const cases: [string, string][] = [
    ['TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD', 'Taiwan Semiconductor Manufacturing Co Ltd'],
    ['CANADIAN NATURAL RESOURCES Ltd', 'Canadian Natural Resources Ltd'],
    ['COSTCO WHOLESALE CORP /NEW', 'Costco Wholesale Corp'],
    ['Ferguson Enterprises Inc. /DE/', 'Ferguson Enterprises Inc.'],
    ['LIFECORE BIOMEDICAL, INC. \\DE\\', 'Lifecore Biomedical, Inc.'],
    ['STARZ ENTERTAINMENT CORP /CN/', 'Starz Entertainment Corp'],
    ['AT&T INC', 'AT&T Inc'],
    ['COCA-COLA CO', 'Coca-Cola Co'],
    ['Apple Inc.', 'Apple Inc.'],
    ['ExxonMobil Holdings Corp', 'ExxonMobil Holdings Corp'],
    ['CoreWeave, Inc.', 'CoreWeave, Inc.'],
  ];
  for (const [raw, want] of cases) {
    test(`${raw} -> ${want}`, () => assert.equal(displayName(raw), want));
  }
});

describe('dates', () => {
  test('formatDate', () => {
    assert.equal(formatDate('2025-12-31'), 'December 31, 2025');
    assert.equal(formatDate('2026-04-03'), 'April 3, 2026');
  });
  test('formatMonthYear', () => assert.equal(formatMonthYear('2026-07-01'), 'July 2026'));
  test('daysBetween counts calendar days and ignores time zones', () => {
    assert.equal(daysBetween('2025-01-26', '2026-01-25'), 364);
    assert.equal(daysBetween('2024-12-31', '2025-12-31'), 365);
    assert.equal(daysBetween('2023-12-31', '2024-12-31'), 366);
  });
});

describe('every message is plain English', () => {
  const company = { cik: 1, name: 'EXAMPLE HOLDINGS INC' };
  const all: [string, string][] = [
    ['files20f', messages.files20f(company, 'EX')],
    ['files40f', messages.files40f(company, 'EX')],
    ['onlyOne', messages.onlyOne10k(company, 'EX', '2025-12-31')],
    ['successor', messages.successorNo10k(company, 'EX', '2026-07-01')],
    ['no10k', messages.no10k(company, 'EX')],
    ['fyChange', messages.fiscalYearChange(company, 'EX', '2025-12-31')],
    ['missing', messages.missingPriorYear(company, 'EX', '2025-12-31', '2023-12-31')],
    ['notFound', messages.priorNotFound(company, 'EX', '2025-12-31')],
    ['unknown', messages.unknownTicker('ZZZZ')],
    ['invalid', messages.invalidTicker()],
    ['amended one', messages.amendedNote(company, [{ reportDate: '2025-12-31', count: 1, latestFiled: '2026-04-30' }])],
    ['amended two', messages.amendedNote(company, [
      { reportDate: '2025-12-31', count: 1, latestFiled: '2026-04-30' },
      { reportDate: '2024-12-31', count: 2, latestFiled: '2025-04-30' },
    ])],
    ['transition', messages.transitionNote(company, '2025-12-31')],
    ['old', messages.oldReportNote(company, '2024-03-01')],
  ];
  for (const [label, text] of all) {
    test(label, () => assertPlainMessage(text, label));
  }

  test('company messages name the company and the ticker', () => {
    for (const [label, text] of all.slice(0, 8)) {
      assert.match(text, /Example Holdings Inc \(EX\)/, label);
    }
  });
});
