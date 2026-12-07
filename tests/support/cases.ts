import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MatchResult, NoteCode, ReasonCode } from '../../extension/src/shared/types.ts';
import { displayName } from '../../extension/src/shared/messages.ts';

export interface ExpectedCase {
  ticker: string;
  cik: number;
  why: string;
  expect: 'pair' | 'no-pair';
  current?: string;
  prior?: string;
  notes?: NoteCode[];
  reason?: ReasonCode;
}

const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'phase1');

export function loadExpectedCases(): ExpectedCase[] {
  const raw = JSON.parse(readFileSync(join(FIXTURES, 'expected-pairs.json'), 'utf8')) as { cases: ExpectedCase[] };
  return raw.cases;
}

export function historyFixturePath(ticker: string): string {
  return join(FIXTURES, 'histories', `${ticker}.json`);
}

/** Words that would make a message read like investment advice. */
const ADVICE_WORDS = /\b(buy|sell|hold|invest(ment|or|ing)?|recommend\w*|bullish|bearish|signal)\b/i;

/** Plain-English rules for every message a user can see. */
export function assertPlainMessage(text: string, label: string): void {
  assert.ok(text.length > 20, `${label}: message is too short: ${text}`);
  assert.doesNotMatch(text, ADVICE_WORDS, `${label}: message sounds like advice: ${text}`);
  assert.doesNotMatch(text, /\b(CIK|accession|registrant|issuer|EDGAR)\b/i, `${label}: message uses jargon: ${text}`);
}

export function checkCase(c: ExpectedCase, result: MatchResult): void {
  const label = `${c.ticker} (${c.why})`;
  if (c.expect === 'pair') {
    assert.equal(result.kind, 'pair', `${label}: expected a filing pair, got message: ${result.kind === 'no-pair' ? result.message : ''}`);
    if (result.kind !== 'pair') return;
    assert.equal(result.company.cik, c.cik, `${label}: wrong company`);
    assert.equal(result.current.form, '10-K', `${label}: current must be an original 10-K`);
    assert.equal(result.prior.form, '10-K', `${label}: prior must be an original 10-K`);
    assert.equal(result.current.accession, c.current, `${label}: wrong current filing`);
    assert.equal(result.prior.accession, c.prior, `${label}: wrong prior filing`);
    assert.deepEqual(result.notes.map((n) => n.code).sort(), [...(c.notes ?? [])].sort(), `${label}: wrong notes`);
    for (const n of result.notes) assertPlainMessage(n.text, `${label} note ${n.code}`);
  } else {
    assert.equal(result.kind, 'no-pair', `${label}: expected a message, got a pair`);
    if (result.kind !== 'no-pair') return;
    assert.equal(result.reason, c.reason, `${label}: wrong reason. Message: ${result.message}`);
    assert.equal(result.company?.cik, c.cik, `${label}: wrong company`);
    // Name the company, then say what Redline can't do yet.
    assert.ok(result.company && result.message.includes(displayName(result.company.name)), `${label}: message must name the company: ${result.message}`);
    assert.ok(result.message.includes(`(${c.ticker})`), `${label}: message must include the ticker: ${result.message}`);
    assert.match(result.message, /Redline (can't|can only|needs)/, `${label}: message must say what Redline can't do: ${result.message}`);
    assertPlainMessage(result.message, label);
  }
}
