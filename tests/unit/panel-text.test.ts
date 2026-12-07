/**
 * What the side panel says, in plain English, for each state (Phase 3 plan, approved 2026-12-07).
 * The successor-company case (XOM) reuses the Phase 1 message, tested in messages.test.ts.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { assertPlainMessage } from '../support/cases.ts';
import { loadSource, untilSource, type DisplayParagraph, type ItemId, type PanelTextModule, type SectionState } from '../support/engine.ts';

const opts = untilSource('sidepanel/panel-text');
const load = () => loadSource<PanelTextModule>('sidepanel/panel-text');
const POINTER = 'Refer to pages 6 through 42 of the Annual Report to Stockholders, which are incorporated herein by reference.';

describe('side panel text', () => {
  test('not-investment-advice line', opts, async () => {
    assert.equal((await load()).NOT_ADVICE, 'Redline describes changes in public filings. Not investment advice.');
  });

  test('section titles', opts, async () => {
    const { sectionTitle } = await load();
    const want: Record<ItemId, string> = {
      '1A': 'Risk Factors (Item 1A)',
      '1C': 'Cybersecurity (Item 1C)',
      '3': 'Legal Proceedings (Item 3)',
      '7': 'Management’s Discussion and Analysis (Item 7)',
    };
    for (const [item, title] of Object.entries(want)) assert.equal(sectionTitle(item as ItemId), title);
  });

  test('header names the company and both years', opts, async () => {
    const t = (await load()).headerText('Apple Inc.', '2024-09-28', '2023-09-30');
    assert.equal(t, 'Apple Inc. · Yearly report (10-K) for the year ended September 28, 2024, compared with the year ended September 30, 2023');
  });

  test('score explains itself', opts, async () => {
    const t = (await load()).scoreText(23, 0.77);
    assert.match(t, /^Change score: 23 out of 100\./);
    assert.match(t, /0 means the same words/);
    assert.match(t, /100 means entirely different words/);
    assert.match(t, /Numbers and dates are ignored/);
    assertPlainMessage(t, 'score');
  });

  test('score says it measures wording, not importance (added 2026-12-07)', opts, async () => {
    const SENTENCE = 'The score measures how much the wording changed, not how important the change is. Compare the counts below.';
    const { scoreText } = await load();
    for (const [score, sim] of [[23, 0.77], [0, 0.997555], [0, 1], [100, 0]] as const) {
      assert.ok(scoreText(score, sim).includes(SENTENCE), `scoreText(${score}, ${sim})`);
    }
  });

  describe('PLAN.md "Change score display"', () => {
    test('a score that rounds to 0 while the text changed reads "under 1"', opts, async () => {
      const { scoreText } = await load();
      assert.match(scoreText(0, 0.997555), /^Change score: under 1 out of 100\./);
    });
    test('identical sections read 0', opts, async () => {
      assert.match((await load()).scoreText(0, 1), /^Change score: 0 out of 100\./);
    });
    test('1 and up read as the number', opts, async () => {
      assert.match((await load()).scoreText(1, 0.99), /^Change score: 1 out of 100\./);
    });
  });

  test('paragraph counts always show added, removed, reworded and moved, zeros included', opts, async () => {
    const { countsText } = await load();
    assert.equal(countsText({ added: 4, deleted: 2, reworded: 9, moved: 1, unchanged: 112 }), 'Paragraphs: 4 added · 2 removed · 9 reworded · 1 moved · 112 unchanged');
    assert.equal(countsText({ added: 0, deleted: 0, reworded: 0, moved: 0, unchanged: 12 }), 'Paragraphs: 0 added · 0 removed · 0 reworded · 0 moved · 12 unchanged');
  });

  describe('flagged filing (cross-reference layout)', () => {
    for (const [which, years] of [['current', ['2024']], ['prior', ['2023']], ['both', ['2024', '2023']]] as const) {
      test(which, opts, async () => {
        const t = (await load()).flaggedText('GE Aerospace', which, '2024-12-31', '2023-12-31');
        assertPlainMessage(t, `flagged ${which}`);
        assert.match(t, /GE Aerospace/);
        for (const y of years) assert.match(t, new RegExp(y));
        assert.match(t, /index/);
        assert.match(t, /can’t compare|can't compare/);
        assert.match(t, /SEC\.gov/);
      });
    }
  });

  describe('section states', () => {
    const cases: [Exclude<SectionState, 'compared'>, ItemId, string, { current: string | null; prior: string | null } | undefined, RegExp[]][] = [
      ['pointer-only', '7', '2024-12-31', { current: POINTER, prior: null }, [/Management’s Discussion and Analysis \(Item 7\)/, /Refer to pages 6 through 42/, /doesn’t read exhibits/, /no change score/]],
      ['pointer-only', '3', '2024-12-31', { current: null, prior: POINTER }, [/last year/, /Refer to pages 6 through 42/, /no change score/]],
      ['not-required', '1A', '2024-12-31', undefined, [/Smaller companies/, /Risk Factors/, /no change score/]],
      ['absent', '3', '2024-12-31', undefined, [/couldn’t find/, /Legal Proceedings \(Item 3\)/, /SEC\.gov/]],
      ['absent', '1C', '2023-09-30', undefined, [/December 15, 2023/, /doesn’t have one/]],
      ['new-section', '1C', '2024-09-28', undefined, [/^New section/, /Cybersecurity/, /no change score/]],
      ['required-but-missing', '1C', '2023-12-31', undefined, [/December 15, 2023/, /December 31, 2023/, /couldn’t find/, /SEC\.gov/]],
      ['not-in-this-year', '3', '2024-12-31', undefined, [/Legal Proceedings \(Item 3\)/, /last year/, /no change score/]],
    ];
    for (const [state, item, date, pointerText, patterns] of cases) {
      test(`${state}, Item ${item}`, opts, async () => {
        const t = (await load()).sectionStateText(state, { company: 'Example Holdings Inc.', item, currentReportDate: date, pointerText });
        assertPlainMessage(t, state);
        assert.match(t, /Example Holdings Inc\./, 'names the company');
        for (const p of patterns) assert.match(t, p);
      });
    }
  });

  describe('paragraph markers: a changed number never looks untouched', () => {
    const para = (over: Partial<DisplayParagraph>): DisplayParagraph => ({
      kind: 'unchanged',
      oldText: 'The Company had $6.0 billion of commercial paper outstanding.',
      newText: 'The Company had $6.0 billion of commercial paper outstanding.',
      moved: false,
      minorEdits: false,
      similarity: 1,
      diff: null,
      ...over,
    });
    const dollarChanged = para({
      newText: 'The Company had $10.0 billion of commercial paper outstanding.',
      minorEdits: true,
      diff: [
        { op: 'equal', text: 'The Company had ' },
        { op: 'delete', text: '$6.0' },
        { op: 'insert', text: '$10.0' },
        { op: 'equal', text: ' billion of commercial paper outstanding.' },
      ],
    });

    test('identical text: folded under Unchanged, no marker', opts, async () => {
      const { paragraphLabels, foldedUnderUnchanged } = await load();
      assert.equal(foldedUnderUnchanged(para({})), true);
      assert.deepEqual(paragraphLabels(para({})), ['Unchanged']);
    });

    test('a dollar amount changed: shown in place with its marker', opts, async () => {
      const { paragraphLabels, foldedUnderUnchanged } = await load();
      assert.equal(foldedUnderUnchanged(dollarChanged), false);
      assert.deepEqual(paragraphLabels(dollarChanged), ['Unchanged', 'Only numbers, dates or punctuation changed']);
      assert.notDeepEqual(paragraphLabels(dollarChanged), paragraphLabels(para({})));
    });

    test('small wording changes above 0.95: shown in place with its marker', opts, async () => {
      const { paragraphLabels, foldedUnderUnchanged } = await load();
      const p = para({ newText: 'The Company had $6.0 billion of commercial paper outstanding at year end.', similarity: 0.97, diff: [] });
      assert.equal(foldedUnderUnchanged(p), false);
      assert.deepEqual(paragraphLabels(p), ['Unchanged', 'Small wording changes']);
    });

    test('a moved paragraph is shown in place, even with identical text', opts, async () => {
      const { paragraphLabels, foldedUnderUnchanged } = await load();
      assert.equal(foldedUnderUnchanged(para({ moved: true })), false);
      assert.deepEqual(paragraphLabels(para({ moved: true })), ['Unchanged', 'Moved']);
    });

    test('other kinds', opts, async () => {
      const { paragraphLabels, foldedUnderUnchanged } = await load();
      assert.deepEqual(paragraphLabels(para({ kind: 'added', oldText: null })), ['Added']);
      assert.deepEqual(paragraphLabels(para({ kind: 'deleted', newText: null })), ['Removed']);
      assert.deepEqual(paragraphLabels(para({ kind: 'reworded', similarity: 0.7, moved: true })), ['Reworded', 'Moved']);
      assert.deepEqual(paragraphLabels(para({ kind: 'new', oldText: null })), []);
      for (const kind of ['added', 'deleted', 'reworded', 'new'] as const) assert.equal(foldedUnderUnchanged(para({ kind })), false);
    });
  });
});
