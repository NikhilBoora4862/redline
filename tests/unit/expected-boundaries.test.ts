/**
 * The expected boundaries the section finder is tested against are fully reviewed: every one of the
 * 200 sections has a Correct verdict in verdicts.json that was given on exactly the current draft.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const FIX = join(import.meta.dirname, '..', 'fixtures', 'phase2');
const boundaries = JSON.parse(readFileSync(join(FIX, 'boundaries.json'), 'utf8'));
const { verdicts } = JSON.parse(readFileSync(join(FIX, 'verdicts.json'), 'utf8'));
const filings = JSON.parse(readFileSync(join(FIX, 'filings.json'), 'utf8')).filings as { id: string }[];

// Same hash as tests/review.html and scripts/draft_boundaries.py.
function draftHash(entry: unknown): string {
  const s = JSON.stringify(entry);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

describe('expected boundaries', () => {
  test('cover all 50 filings, 4 sections each, with a line checksum', () => {
    assert.deepEqual(Object.keys(boundaries.filings).sort(), filings.map((f) => f.id).sort());
    for (const [id, f] of Object.entries<{ linesSha256: string; sections: object }>(boundaries.filings)) {
      assert.match(f.linesSha256, /^[0-9a-f]{64}$/, id);
      assert.deepEqual(Object.keys(f.sections).sort(), ['1A', '1C', '3', '7'], id);
    }
  });

  test('are REVIEWED: every section has a Correct verdict given on exactly this draft', () => {
    assert.equal(boundaries.status, 'REVIEWED');
    const problems: string[] = [];
    for (const [id, f] of Object.entries<{ sections: Record<string, unknown> }>(boundaries.filings)) {
      for (const [item, entry] of Object.entries(f.sections)) {
        const v = verdicts[id]?.[item];
        if (!v) problems.push(`${id} ${item}: no verdict`);
        else if (v.verdict !== 'correct') problems.push(`${id} ${item}: marked ${v.verdict}`);
        else if (v.draftHash !== draftHash(entry)) problems.push(`${id} ${item}: draft changed after review`);
      }
    }
    assert.deepEqual(problems, []);
  });
});
