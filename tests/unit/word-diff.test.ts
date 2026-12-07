/**
 * wordDiff: the word-level diff shown inside a reworded pair (PLAN.md "Reworded"). The parts rebuild both texts
 * exactly, keep the most words in common (a longest common subsequence of words), and never contain empty or
 * repeated adjacent parts.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, until, type WordDiffModule, type WordDiffPart } from '../support/engine.ts';

const opts = until('word-diff');
const diff = async (a: string, b: string) => (await loadEngine<WordDiffModule>('word-diff')).wordDiff(a, b);

const rebuildOld = (parts: WordDiffPart[]) => parts.filter((p) => p.op !== 'insert').map((p) => p.text).join('');
const rebuildNew = (parts: WordDiffPart[]) => parts.filter((p) => p.op !== 'delete').map((p) => p.text).join('');
const words = (parts: WordDiffPart[], op: WordDiffPart['op']) =>
  parts.filter((p) => p.op === op).flatMap((p) => p.text.split(/\s+/).filter(Boolean));

const PAIRS: [string, string][] = [
  ['the quick brown fox', 'the slow brown fox'],
  ['', 'Something new.'],
  ['Something old.', ''],
  ['', ''],
  ['Same text.', 'Same text.'],
  ['alpha beta gamma', 'delta epsilon'],
  ['Political events, trade and other international disputes, war, terrorism', 'Political events, trade and other international disputes, geopolitical tensions, conflict, terrorism'],
  ['Line one\nline two', 'Line one\nline 2'],
  ['spaces  kept   exactly', 'spaces kept exactly'],
  ['The Company’s “App Store” terms', 'The Company’s “App Store” and iOS terms'],
];

describe('wordDiff', () => {
  for (const [a, b] of PAIRS) {
    test(`rebuilds both texts: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`, opts, async () => {
      const parts = await diff(a, b);
      assert.equal(rebuildOld(parts), a);
      assert.equal(rebuildNew(parts), b);
      for (const p of parts) assert.notEqual(p.text, '', 'no empty parts');
      for (let i = 1; i < parts.length; i++) assert.notEqual(parts[i]!.op, parts[i - 1]!.op, 'adjacent parts of the same kind are merged');
    });
  }

  test('one word swapped', opts, async () => {
    const parts = await diff('the quick brown fox', 'the slow brown fox');
    assert.deepEqual(words(parts, 'delete'), ['quick']);
    assert.deepEqual(words(parts, 'insert'), ['slow']);
    assert.deepEqual(words(parts, 'equal'), ['the', 'brown', 'fox']);
  });

  test('words inserted in the middle', opts, async () => {
    const parts = await diff(
      'Political events, trade and other international disputes, war, terrorism',
      'Political events, trade and other international disputes, geopolitical tensions, conflict, terrorism',
    );
    assert.deepEqual(words(parts, 'delete'), ['war,']);
    assert.deepEqual(words(parts, 'insert'), ['geopolitical', 'tensions,', 'conflict,']);
  });

  test('identical text is one equal part', opts, async () => {
    assert.deepEqual(await diff('Same text.', 'Same text.'), [{ op: 'equal', text: 'Same text.' }]);
  });

  test('keeps the most words in common', opts, async () => {
    const parts = await diff('a b c d e f', 'a x c d y f');
    assert.deepEqual(words(parts, 'equal'), ['a', 'c', 'd', 'f']);
  });

  test('a long paragraph with a few edits', opts, async () => {
    const base = Array.from({ length: 3000 }, (_, i) => `word${i % 97}`);
    const edited = [...base];
    edited[10] = 'changed';
    edited.splice(1500, 0, 'inserted', 'words');
    edited.splice(2900, 1);
    const parts = await diff(base.join(' '), edited.join(' '));
    assert.equal(rebuildOld(parts), base.join(' '));
    assert.equal(rebuildNew(parts), edited.join(' '));
    assert.deepEqual(words(parts, 'insert'), ['changed', 'inserted', 'words']);
    assert.equal(words(parts, 'delete').length, 2);
  });
});
