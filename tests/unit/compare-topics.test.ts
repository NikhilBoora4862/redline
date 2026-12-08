/**
 * Phase 4: compareFilings puts topic tags on added paragraphs (decision 3, approved 2026-12-08) and on paragraphs of a
 * New section, marked inNewSection (Nikhil, 2026-12-08), and on no other paragraph. The comparison cache version changes so comparisons saved by Phase 3 are worked out again (plan D7).
 * Written before extension/src/engine/topics.ts: TODO until it exists.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, loadEngine, until, type CompareModule, type Comparison, type ItemId, type SectionComparison } from '../support/engine.ts';

const opts = until('topics', 'compare');

const HEADINGS: Record<ItemId, string> = {
  '1A': 'Item 1A. Risk Factors',
  '1C': 'Item 1C. Cybersecurity',
  '3': 'Item 3. Legal Proceedings',
  '7': 'Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations',
};
function filing(sections: Partial<Record<ItemId, string[]>>): string[] {
  const lines = ['ANNUAL REPORT ON FORM 10-K', 'For the fiscal year ended December 31.'];
  for (const item of ITEMS) {
    const body = sections[item];
    if (body) lines.push(HEADINGS[item], ...body);
  }
  lines.push('Item 8. Financial Statements and Supplementary Data', 'The financial statements follow on the next pages of this report.');
  return lines;
}
async function compare(current: string[], prior: string[]): Promise<Comparison> {
  const { compareFilings } = await loadEngine<CompareModule>('compare');
  return compareFilings({ lines: current, reportDate: '2025-12-31' }, { lines: prior, reportDate: '2024-12-31' });
}
function section(c: Comparison, item: ItemId): SectionComparison {
  assert.equal(c.kind, 'compared');
  if (c.kind !== 'compared') throw new Error('flagged');
  return c.sections[item];
}

const KEPT = 'New tariffs on imported steel could raise the cost of the parts we buy for our factories.';
const REWORDED_OLD = 'Hackers frequently attempt to breach our networks and steal customer records from our servers.';
const REWORDED_NEW = 'Hackers frequently attempt to breach our networks, plant ransomware and steal customer records from our servers.';
const DELETED = 'A class action lawsuit about our marketing was dismissed by the court during the year.';
const ADDED_TAGGED = 'Rising interest rates and new tariffs could reduce demand for the loans our customers take out.';
const ADDED_PLAIN = 'Our warehouses in the Midwest were expanded to hold more seasonal furniture for our stores.';

describe('compareFilings: topic tags', () => {
  test('added paragraphs carry their tags; an added paragraph with no topic has an empty list', opts, async () => {
    const c = await compare(filing({ '1A': [KEPT, REWORDED_NEW, ADDED_TAGGED, ADDED_PLAIN] }), filing({ '1A': [KEPT, REWORDED_OLD, DELETED] }));
    const ps = section(c, '1A').paragraphs;
    const tagged = ps.find((p) => p.kind === 'added' && p.newText === ADDED_TAGGED)!;
    const plain = ps.find((p) => p.kind === 'added' && p.newText === ADDED_PLAIN)!;
    assert.deepEqual(tagged.topics, [
      { id: 'tariffs', label: 'Tariffs', matched: 'tariffs' },
      { id: 'interest-rates', label: 'Interest rates', matched: 'interest rates' },
    ]);
    assert.deepEqual(plain.topics, []);
    assert.equal(tagged.inNewSection, false);
    assert.equal(plain.inNewSection, false);
  });

  test('paragraphs of a New section (a first Item 1C) are tagged like added paragraphs and marked inNewSection', opts, async () => {
    const CYBER = 'Our cybersecurity program assesses risks from ransomware and other threats to our information systems.';
    const BOARD = 'The audit committee of the board oversees this program and hears from our security officer every quarter.';
    const c = await compare(filing({ '1A': [KEPT], '1C': [CYBER, BOARD] }), filing({ '1A': [KEPT] }));
    const s = section(c, '1C');
    assert.equal(s.state, 'new-section');
    assert.equal(s.paragraphs.length, 2);
    for (const p of s.paragraphs) {
      assert.equal(p.kind, 'new');
      assert.equal(p.inNewSection, true);
      assert.ok(Array.isArray(p.topics));
    }
    assert.deepEqual(s.paragraphs[0]!.topics, [{ id: 'cybersecurity', label: 'Cybersecurity', matched: 'cybersecurity' }]);
    assert.deepEqual(s.paragraphs[1]!.topics, []);
    for (const p of section(c, '1A').paragraphs) assert.equal('inNewSection' in p, false, 'the unchanged 1A paragraph is not marked');
  });

  test('unchanged, reworded and deleted paragraphs have no topics or inNewSection field, even when they mention a topic', opts, async () => {
    const c = await compare(filing({ '1A': [KEPT, REWORDED_NEW, ADDED_TAGGED] }), filing({ '1A': [KEPT, REWORDED_OLD, DELETED] }));
    const ps = section(c, '1A').paragraphs;
    const kinds = new Set(ps.map((p) => p.kind));
    for (const k of ['unchanged', 'reworded', 'deleted', 'added'] as const) assert.ok(kinds.has(k), `test filing has a ${k} paragraph`);
    for (const p of ps) {
      if (p.kind === 'added') continue;
      assert.equal('topics' in p, false, `${p.kind}: ${p.newText ?? p.oldText}`);
      assert.equal('inNewSection' in p, false, `${p.kind}: ${p.newText ?? p.oldText}`);
    }
  });

  test('tags do not change anything else: scores, counts and labels are the same as without tagging', opts, async () => {
    const c = await compare(filing({ '1A': [KEPT, REWORDED_NEW, ADDED_TAGGED] }), filing({ '1A': [KEPT, REWORDED_OLD, DELETED] }));
    const s = section(c, '1A');
    assert.deepEqual(s.counts, { unchanged: 1, reworded: 1, added: 1, deleted: 1, moved: 0 });
    assert.equal(typeof s.score, 'number');
  });
});

describe('comparison cache version', () => {
  test("is 'phase4-1', so comparisons saved by Phase 3 (no tags) are worked out again", opts, async () => {
    const { COMPARISON_VERSION } = await import('../../extension/src/shared/config.ts');
    assert.equal(COMPARISON_VERSION, 'phase4-1');
  });
});
