/**
 * Phase 4 side panel wording (plan approved 2026-12-08): topic tags and the built-in AI states.
 * Written before the functions exist in extension/src/sidepanel/panel-text.ts: TODO until they do.
 *
 * When the built-in AI is unavailable, everything else in the panel stays the same; one notice is shown once at the
 * top, and there are no Explain buttons.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { assertPlainMessage } from '../support/cases.ts';
import { loadSource, type TopicTag } from '../support/engine.ts';

interface Phase4PanelText {
  topicTagText(tag: TopicTag): string;
  aiNoticeText(state: 'no-api' | 'unavailable'): string;
  aiDownloadText(): string;
  aiDownloadingText(fraction: number): string;
  explainButtonText(addedCount: number): string;
  AI_LABEL: string;
  SOURCE_LINK_TEXT: string;
  TRY_AGAIN_TEXT: string;
  explainFailedText(reason: 'failed' | 'rejected'): string;
  explainTooLongText(): string;
  aiSwitchText(enabled: boolean): string;
}

const mod = (await loadSource<Record<string, unknown>>('sidepanel/panel-text')) as Partial<Phase4PanelText>;
const opts = typeof mod.aiNoticeText === 'function' ? {} : { todo: 'not written yet: Phase 4 AI text in extension/src/sidepanel/panel-text.ts' };
const tagOpts = typeof mod.topicTagText === 'function' ? {} : { todo: 'not written yet: topicTagText in extension/src/sidepanel/panel-text.ts' };
const t = () => mod as Phase4PanelText;
/** Curly and straight apostrophes are both fine. */
const plain = (s: string) => s.replace(/’/g, "'");

/**
 * The label under every explanation (Nikhil, 2026-12-08) must say "Not investment advice", which the plain-English
 * advice-word rule forbids. It alone is exempt, by its exact text (Nikhil, 2026-12-08); every other message,
 * including any variation of the label, stays under the rule.
 */
const AI_LABEL_TEXT = 'AI-written. It can be wrong. Not investment advice.';
function assertPlainUnlessLabel(s: string): void {
  if (s === AI_LABEL_TEXT) return;
  assertPlainMessage(s, s.slice(0, 30));
}

describe('side panel text: topic tags', () => {
  test('a tag names the topic and the word that matched', tagOpts, () => {
    assert.equal(t().topicTagText({ id: 'ai', label: 'AI', matched: 'generative AI' }), 'AI · matched "generative AI"');
    assert.equal(t().topicTagText({ id: 'supply-chain', label: 'Supply chain', matched: 'suppliers' }), 'Supply chain · matched "suppliers"');
  });
});

describe('side panel text: built-in AI', () => {
  // Wording set by Nikhil, 2026-12-08 (PLAN.md "Phase 4 Stage 2 decisions"): the same notice whether Chrome reports the
  // model unavailable or the browser has no built-in AI, never naming a Chrome version or operating system, because
  // the cause can be disk space, hardware or policy.
  const UNAVAILABLE = "The built-in AI isn't available on this computer. It needs a recent Chrome and enough free space and memory. Redline works fully without it.";

  test('unavailable: one notice, saying Redline works fully without it', opts, () => {
    assert.equal(plain(t().aiNoticeText('unavailable')), UNAVAILABLE);
  });

  test('no built-in AI in this browser: exactly the same notice', opts, () => {
    assert.equal(plain(t().aiNoticeText('no-api')), UNAVAILABLE);
  });

  test('the notice names no Chrome version and no operating system', opts, () => {
    for (const state of ['unavailable', 'no-api'] as const) {
      const s = t().aiNoticeText(state);
      assert.doesNotMatch(s, /\d/, s);
      assert.doesNotMatch(s, /Windows|mac ?OS|Linux|Chrome ?OS|Chromebook|Android|iOS/i, s);
    }
  });

  test('download offer says Chrome downloads it from Google, one time, several GB, and never starts on its own', opts, () => {
    const s = t().aiDownloadText();
    assert.match(s, /Google/);
    assert.match(s, /one time/i);
    assert.match(s, /GB/);
  });

  test('download progress in whole percent', opts, () => {
    assert.match(t().aiDownloadingText(0.42), /42%/);
    assert.match(t().aiDownloadingText(0), /0%/);
    assert.match(t().aiDownloadingText(1), /100%/);
  });

  test('the Explain button counts the added paragraphs', opts, () => {
    assert.equal(t().explainButtonText(1), 'Explain the added paragraph');
    assert.equal(t().explainButtonText(3), 'Explain the 3 added paragraphs');
  });

  test('the label under every explanation: exactly this text (changed by Nikhil, 2026-12-08)', opts, () => {
    assert.equal(t().AI_LABEL, 'AI-written. It can be wrong. Not investment advice.');
  });

  test('each sentence links to its paragraph with a short link text', opts, () => {
    assert.equal(t().SOURCE_LINK_TEXT, 'source paragraph');
  });

  test('the small button under a failed or rejected explanation, for that paragraph only (Nikhil, 2026-12-10)', opts, () => {
    assert.equal(t().TRY_AGAIN_TEXT, 'Try again');
  });

  test('a failed or rejected explanation', opts, () => {
    for (const r of ['failed', 'rejected'] as const) {
      assert.equal(plain(t().explainFailedText(r)), "Redline couldn't explain this paragraph. The paragraph itself is shown above.");
    }
    assert.match(t().explainTooLongText(), /too long/);
  });

  test('the on/off switch', opts, () => {
    assert.equal(plain(t().aiSwitchText(true)), "Explanations from Chrome's built-in AI: On");
    assert.equal(plain(t().aiSwitchText(false)), "Explanations from Chrome's built-in AI: Off");
  });

  test('all of it is plain English with no advice', opts, () => {
    const all = [
      t().aiNoticeText('unavailable'), t().aiNoticeText('no-api'), t().aiDownloadText(), t().aiDownloadingText(0.5),
      t().explainButtonText(2), t().AI_LABEL, t().explainFailedText('failed'), t().explainTooLongText(), t().aiSwitchText(true),
    ];
    for (const s of all) assertPlainUnlessLabel(s);
  });

  test('the advice-word exemption is narrow: only the exact label text', opts, async () => {
    // Any other message containing "investment" still fails, including near copies of the label.
    for (const s of [
      'This message mentions an investment in passing.',
      'Not investment advice. AI-written. It can be wrong.',
      `${AI_LABEL_TEXT} `,
      `${AI_LABEL_TEXT} Read the paragraph.`,
      AI_LABEL_TEXT.replace('AI-written', 'Written by AI'),
    ]) {
      assert.throws(() => assertPlainUnlessLabel(s), /sounds like advice/, s);
    }
    // A model answer containing advice words is still rejected by the answer checks.
    const ai = await loadSource<{ checkExplanation(output: string, paragraph: string): { ok: boolean; why?: string } }>('sidepanel/ai');
    const paragraph = 'New tariffs on imported steel could raise the cost of the parts we buy.';
    for (const sentence of ['This is not investment advice.', 'You should sell the stock.', 'The stock looks undervalued.']) {
      assert.deepEqual(ai.checkExplanation(JSON.stringify({ sentences: [sentence] }), paragraph), { ok: false, why: 'advice' }, sentence);
    }
  });
});
