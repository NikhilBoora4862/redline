/**
 * Phase 2 acceptance test (npm run test:phase2). Uses the 50 real filings in .cache/filings,
 * downloading any that are missing (SEC only, 2 per second, checksums verified).
 *
 * 1. extractLines(decodeFiling(bytes)) produces exactly the lines the reviewed boundaries were drawn on
 *    (same checksum as scripts/draft_boundaries.py) for every filing.
 * 2. findSections matches the reviewed boundaries exactly for every filing except GE and Citigroup.
 *    Those two use a cross-reference layout: they must be flagged and must return no boundaries.
 *    The test fails if any other filing is flagged. (PLAN.md Phase 2: 48 exact, 2 flagged.)
 */
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cachedPath, ensurePhase2Filings, loadPhase2Filings } from '../support/phase2-filings.ts';
import { ITEMS, loadEngine, until, type DecodeModule, type SectionsModule, type TextLinesModule } from '../support/engine.ts';

const FLAGGED = new Set(['GE-2024-12-31', 'C-2023-12-31']);
const ITEM_1C_REQUIRED_FROM = '2023-12-15';

type Expected =
  | { status: 'present' | 'not-required' | 'pointer'; startLine: number; endLine: number }
  | { status: 'absent' };
const boundaries = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'phase2', 'boundaries.json'), 'utf8')) as {
  status: string;
  filings: Record<string, { lineCount: number; linesSha256: string; sections: Record<string, Expected> }>;
};
const filings = loadPhase2Filings();
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

const lines = new Map<string, string[]>();

describe('Phase 2 acceptance', () => {
  before(async () => {
    await ensurePhase2Filings((m) => console.log(m));
  });

  test('the expected boundaries are the reviewed set', () => {
    assert.equal(boundaries.status, 'REVIEWED');
    assert.equal(filings.length, 50);
    for (const id of FLAGGED) assert.ok(boundaries.filings[id], `${id} is in the test set`);
  });

  test('text extraction gives exactly the reviewed lines for all 50 filings', until('decode', 'text-lines'), async () => {
    const { decodeFiling } = await loadEngine<DecodeModule>('decode');
    const { extractLines } = await loadEngine<TextLinesModule>('text-lines');
    const diffs: string[] = [];
    let slowest = { id: '', ms: 0, mb: 0 };
    for (const f of filings) {
      const bytes = readFileSync(cachedPath(f));
      const t0 = performance.now();
      const got = extractLines(decodeFiling(bytes));
      const ms = performance.now() - t0;
      if (ms > slowest.ms) slowest = { id: f.id, ms, mb: bytes.length / 1e6 };
      lines.set(f.id, got);
      const want = boundaries.filings[f.id]!;
      if (sha256(got.join('\n')) !== want.linesSha256) diffs.push(`${f.id}: ${got.length} lines (expected ${want.lineCount})`);
    }
    console.log(`slowest extraction: ${slowest.id}, ${slowest.mb.toFixed(1)} MB in ${slowest.ms.toFixed(0)} ms`);
    assert.deepEqual(diffs, [], 'extracted lines differ from the reviewed drafts');
  });

  test('section finder: 48 filings match exactly, only GE and Citigroup are flagged', until('decode', 'text-lines', 'sections', 'headings', 'section-end', 'classify', 'layout'), async () => {
    const { findSections } = await loadEngine<SectionsModule>('sections');
    assert.equal(lines.size, 50, 'the extraction test must run first');
    const rows: string[] = [];
    const problems: string[] = [];
    let slowest = { id: '', ms: 0 };
    for (const f of filings) {
      const t0 = performance.now();
      const r = findSections(lines.get(f.id)!, f.reportDate);
      const ms = performance.now() - t0;
      if (ms > slowest.ms) slowest = { id: f.id, ms };
      if (FLAGGED.has(f.id)) {
        if (!r.flagged) problems.push(`${f.id}: expected flagged (cross-reference layout), got boundaries`);
        else if ('sections' in r) problems.push(`${f.id}: flagged but still returned boundaries`);
        rows.push(`${f.id.padEnd(18)} flagged (${r.flagged ? r.reason : 'NOT FLAGGED'})`);
        continue;
      }
      if (r.flagged) {
        problems.push(`${f.id}: flagged (${r.reason}), but only GE and Citigroup may be flagged`);
        rows.push(`${f.id.padEnd(18)} FLAGGED`);
        continue;
      }
      const cells: string[] = [];
      for (const item of ITEMS) {
        const want = boundaries.filings[f.id]!.sections[item]!;
        const got = r.sections[item];
        let ok = got.status === want.status;
        if (ok && want.status !== 'absent' && got.status !== 'absent') ok = got.startLine === want.startLine && got.endLine === want.endLine;
        if (ok && got.status === 'absent') ok = got.requiredButMissing === (item === '1C' && f.reportDate >= ITEM_1C_REQUIRED_FROM);
        if (!ok) {
          const show = (s: { status: string; startLine?: number; endLine?: number }) => (s.status === 'absent' ? 'absent' : `${s.status} ${s.startLine! + 1}-${s.endLine! + 1}`);
          problems.push(`${f.id} Item ${item}: expected ${show(want)}, got ${show(got)}`);
        }
        cells.push(`${item}:${ok ? 'ok' : 'WRONG'}`);
      }
      rows.push(`${f.id.padEnd(18)} ${cells.join('  ')}`);
    }
    console.log(rows.join('\n'));
    console.log(`slowest section finding: ${slowest.id} in ${slowest.ms.toFixed(0)} ms`);
    assert.deepEqual(problems, []);
  });
});
