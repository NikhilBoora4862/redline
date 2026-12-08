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

describe('side panel text: topic tags', () => {
  test('a tag names the topic and the word that matched', tagOpts, () => {
    assert.equal(t().topicTagText({ id: 'ai', label: 'AI', matched: 'generative AI' }), 'AI · matched "generative AI"');
    assert.equal(t().topicTagText({ id: 'supply-chain', label: 'Supply chain', matched: 'suppliers' }), 'Supply chain · matched "suppliers"');
  });
});

describe('side panel text: built-in AI', () => {
  const UNAVAILABLE = "Plain-English explanations need Chrome's built-in AI, which isn't available on this computer. Everything else in Redline works without it.";

  test('unavailable: one notice, saying everything else works', opts, () => {
    assert.equal(plain(t().aiNoticeText('unavailable')), UNAVAILABLE);
  });

  test('no built-in AI in this browser: the same notice, plus what Chrome and computer it needs', opts, () => {
    const s = plain(t().aiNoticeText('no-api'));
    assert.ok(s.startsWith(UNAVAILABLE), s);
    const extra = s.slice(UNAVAILABLE.length);
    assert.match(extra, /Chrome/);
    assert.match(extra, /computer/);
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

  test('the label under every explanation', opts, () => {
    assert.equal(plain(t().AI_LABEL), "Written by Chrome's built-in AI on this computer. It can be wrong. Read the paragraph.");
  });

  test('each sentence links to its paragraph with a short link text', opts, () => {
    assert.equal(t().SOURCE_LINK_TEXT, 'source paragraph');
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
    for (const s of all) assertPlainMessage(s, s.slice(0, 30));
  });
});
