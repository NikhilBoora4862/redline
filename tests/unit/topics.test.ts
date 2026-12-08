/**
 * Phase 4 topic tags (PLAN.md "Topic tag"; plan approved 2026-12-08). Written before extension/src/engine/topics.ts:
 * TODO until it exists.
 *
 * 1. Matching rules, on made-up keyword lists.
 * 2. topics.json holds exactly the keyword lists Nikhil approved (tests/fixtures/phase4/topics-draft.json until then).
 * 3. The 60 hand-labelled added paragraphs (tests/fixtures/phase4/topic-labels.json), written before any matching code
 *    or keyword list. If a label disagrees with the matcher: stop and show Nikhil the case. Never change a label or a
 *    keyword to make them agree.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, until, TOPIC_IDS, type TopicDef, type TopicsModule } from '../support/engine.ts';

const opts = until('topics');
const load = () => loadEngine<TopicsModule>('topics');
const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'phase4');
const TOPICS_JSON = join(import.meta.dirname, '..', '..', 'extension', 'src', 'engine', 'topics.json');

const T = (id: string, keywords: string[], exclude?: string[]): TopicDef => ({ id, label: id.toUpperCase(), keywords, ...(exclude ? { exclude } : {}) });
const ids = (tags: { id: string }[]) => tags.map((t) => t.id);

describe('topic tags: matching rules', () => {
  test('whole words only: a keyword inside a longer word does not match', opts, async () => {
    const { tagTopics } = await load();
    const topics = [T('cyber', ['cyber']), T('court', ['court'])];
    assert.deepEqual(ids(tagTopics('Production of Cybertruck and Cybercab continued.', topics)), []);
    assert.deepEqual(ids(tagTopics('The courtyard was renovated.', topics)), []);
    assert.deepEqual(ids(tagTopics('Cyber threats are rising; the court ruled.', topics)), ['cyber', 'court']);
  });

  test('digits count as part of a word', opts, async () => {
    const { tagTopics } = await load();
    assert.deepEqual(ids(tagTopics('The COVID19 response.', [T('p', ['covid'])])), []);
    assert.deepEqual(ids(tagTopics('The COVID19 response.', [T('p', ['covid19'])])), ['p']);
  });

  test('hyphens, apostrophes and punctuation end a word', opts, async () => {
    const { tagTopics } = await load();
    const topics = [T('ai', ['AI']), T('cyber', ['cyber']), T('covid', ['covid'])];
    assert.deepEqual(ids(tagTopics('AI-enabled devices', topics)), ['ai']);
    assert.deepEqual(ids(tagTopics('the Company’s AI’s outputs', topics)), ['ai']);
    assert.deepEqual(ids(tagTopics("its AI's outputs", topics)), ['ai']);
    assert.deepEqual(ids(tagTopics('(AI)', topics)), ['ai']);
    assert.deepEqual(ids(tagTopics('cyber-attacks', topics)), ['cyber']);
    assert.deepEqual(ids(tagTopics('COVID-19', topics)), ['covid']);
  });

  test('case: keywords match in any case, except all-capital keywords, which match only in capitals', opts, async () => {
    const { tagTopics } = await load();
    const topics = [T('ai', ['AI']), T('climate', ['climate change']), T('ghg', ['GHG'])];
    assert.deepEqual(ids(tagTopics('Climate Change and CLIMATE CHANGE', topics)), ['climate']);
    assert.deepEqual(ids(tagTopics('Mr. Ai Weiwei and the word ai', topics)), []);
    assert.deepEqual(ids(tagTopics('ghg and Ghg', topics)), []);
    assert.deepEqual(ids(tagTopics('GHG emissions', topics)), ['ghg']);
  });

  test('a run of spaces, line breaks or hyphens between words matches any other such run', opts, async () => {
    const { tagTopics } = await load();
    const topics = [T('sc', ['supply chain']), T('dos', ['denial of service'])];
    for (const text of ['supply chain', 'supply-chain risks', 'supply\nchain', 'supply  chain', 'supply - chain']) {
      assert.deepEqual(ids(tagTopics(text, topics)), ['sc'], text);
    }
    assert.deepEqual(ids(tagTopics('denial-of-service attacks', topics)), ['dos']);
    assert.deepEqual(ids(tagTopics('supplychain', topics)), []);
  });

  test('no stemming: only the forms listed match', opts, async () => {
    const { tagTopics } = await load();
    const topics = [T('t', ['tariff'])];
    assert.deepEqual(ids(tagTopics('new tariffs', topics)), []);
    assert.deepEqual(ids(tagTopics('a new tariff', topics)), ['t']);
  });

  test('a match inside an excluded phrase does not count; another match of the same topic still does', opts, async () => {
    const { tagTopics } = await load();
    const topics = [T('climate', ['climate'], ['business climate', 'economic climate'])];
    assert.deepEqual(ids(tagTopics('The business climate and the economic-climate worsened.', topics)), []);
    assert.deepEqual(ids(tagTopics('The business climate worsened, and climate change raised costs.', topics)), ['climate']);
    assert.deepEqual(ids(tagTopics('Business Climate', topics)), []);
  });

  test('tags come in topic list order, each once', opts, async () => {
    const { tagTopics } = await load();
    const topics = [T('a', ['alpha']), T('b', ['bravo']), T('c', ['charlie'])];
    assert.deepEqual(ids(tagTopics('charlie bravo alpha charlie alpha', topics)), ['a', 'b', 'c']);
  });

  test('each tag carries its label and the keyword of the earliest match (the longest at the same place)', opts, async () => {
    const { tagTopics } = await load();
    const topics = [T('ai', ['AI', 'generative AI', 'machine learning'])];
    assert.deepEqual(tagTopics('We use machine learning and generative AI.', topics), [{ id: 'ai', label: 'AI', matched: 'machine learning' }]);
    assert.deepEqual(tagTopics('We use generative AI and machine learning.', topics), [{ id: 'ai', label: 'AI', matched: 'generative AI' }]);
    assert.deepEqual(tagTopics('Our AI-enabled products', topics), [{ id: 'ai', label: 'AI', matched: 'AI' }]);
  });

  test('empty text, or no match, gives no tags', opts, async () => {
    const { tagTopics } = await load();
    assert.deepEqual(tagTopics('', [T('a', ['alpha'])]), []);
    assert.deepEqual(tagTopics('nothing here', [T('a', ['alpha'])]), []);
  });

  test('keywords are text, not patterns', opts, async () => {
    const { tagTopics } = await load();
    const topics = [T('x', ['a.b', '(c)'])];
    assert.deepEqual(ids(tagTopics('axb', topics)), []);
    assert.deepEqual(ids(tagTopics('see a.b here', topics)), ['x']);
  });
});

describe('topics.json', () => {
  const approved = JSON.parse(readFileSync(join(FIXTURES, 'topics-draft.json'), 'utf8')) as { topics: TopicDef[] };

  test('holds exactly the keyword lists Nikhil approved (never changed without asking him)', { ...(existsSync(TOPICS_JSON) ? {} : { todo: 'not written yet: extension/src/engine/topics.json' }) }, () => {
    const actual = JSON.parse(readFileSync(TOPICS_JSON, 'utf8')) as { topics: TopicDef[] };
    assert.deepEqual(actual.topics, approved.topics);
  });

  test('the approved lists: the 8 topics in order, non-empty, no duplicate keywords', () => {
    assert.deepEqual(approved.topics.map((t) => t.id), TOPIC_IDS);
    for (const t of approved.topics) {
      assert.ok(t.label.length > 0 && t.keywords.length > 0, t.id);
      const lower = t.keywords.map((k) => k.toLowerCase());
      assert.equal(new Set(lower).size, lower.length, `${t.id} has a duplicate keyword`);
    }
  });

  test('pandemics includes COVID-19 and coronavirus variants (Nikhil, 2026-12-08)', () => {
    const p = approved.topics.find((t) => t.id === 'pandemics')!;
    for (const k of ['COVID-19', 'covid', 'covid19', 'coronavirus', 'SARS-CoV-2']) assert.ok(p.keywords.includes(k), k);
  });

  test('TOPICS in the engine is the topics.json list', opts, async () => {
    const { TOPICS } = await load();
    assert.deepEqual(TOPICS, approved.topics);
  });
});

describe('topic tags: the 60 hand-labelled paragraphs', () => {
  interface LabelCase { id: string; how: string; current: string; item: string; index: number; expected: string[]; note?: string; text: string }
  const labels = JSON.parse(readFileSync(join(FIXTURES, 'topic-labels.json'), 'utf8')) as { topics: string[]; cases: LabelCase[] };

  test('the labels file: 60 cases (40 random, 20 picked), known topics only, in list order', () => {
    assert.equal(labels.cases.length, 60);
    assert.equal(labels.cases.filter((c) => c.how === 'random').length, 40);
    assert.deepEqual(labels.topics, TOPIC_IDS);
    for (const c of labels.cases) {
      for (const t of c.expected) assert.ok((TOPIC_IDS as readonly string[]).includes(t), `${c.id}: ${t}`);
      assert.deepEqual(c.expected, TOPIC_IDS.filter((t) => c.expected.includes(t)), `${c.id} labels out of order`);
    }
  });

  for (const c of labels.cases) {
    test(`${c.id} ${c.current} ${c.item} #${c.index}: ${c.expected.length ? c.expected.join(', ') : 'no topics'}`, opts, async () => {
      const { tagTopics } = await load();
      const got = tagTopics(c.text);
      assert.deepEqual(
        got.map((t) => t.id),
        c.expected,
        `STOP and show Nikhil this case; do not change the label or the keywords. Matched: ${JSON.stringify(got)}${c.note ? `. Label note: ${c.note}` : ''}`,
      );
    });
  }
});
