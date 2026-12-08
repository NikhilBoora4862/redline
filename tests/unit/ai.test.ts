/**
 * Phase 4: optional plain-English explanations from Chrome's built-in AI (Prompt API), decisions 5-11 approved
 * 2026-12-08. Written before extension/src/sidepanel/ai.ts: TODO until it exists. Chrome's model is passed in, so these
 * tests use a fake; nothing here touches a real model or the network.
 *
 *   - Explanations run only for added paragraphs, only on a click, one paragraph per conversation.
 *   - Every sentence the AI writes carries the id of the paragraph it explains (PLAN.md Phase 4 acceptance).
 *   - Answers are checked before they are shown: 1-2 sentences, at most 40 words, no advice phrases, no number that
 *     isn't in the paragraph. A rejected answer is never shown or saved.
 *   - Off, unavailable or missing AI: the model is never called.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryCache, type Cache } from '../../extension/src/background/cache.ts';
import { loadSource, untilSource, type ItemId } from '../support/engine.ts';

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
type AiState = 'off' | 'no-api' | Availability;
interface SessionLike {
  prompt(input: string, options?: { responseConstraint?: unknown; signal?: AbortSignal }): Promise<string>;
  clone?(): Promise<SessionLike>;
  destroy(): void;
}
interface LanguageModelLike {
  availability(options?: unknown): Promise<Availability>;
  create(options?: { monitor?: (m: EventTarget) => void; [k: string]: unknown }): Promise<SessionLike>;
}
type Explanation =
  | { paragraphId: string; ok: true; sentences: { text: string; paragraphId: string }[]; fromCache: boolean }
  | { paragraphId: string; ok: false; reason: 'too-long' | 'failed' | 'rejected' };
type Check =
  | { ok: true; sentences: string[] }
  | { ok: false; why: 'not-json' | 'empty' | 'not-one-sentence' | 'too-many-sentences' | 'too-long' | 'advice' | 'new-number' };
interface AiModule {
  AI_PROMPT_VERSION: string;
  AI_SYSTEM_PROMPT: string;
  AI_MAX_PARAGRAPH_CHARS: number;
  AI_MAX_WORDS: number;
  AI_MAX_SENTENCES: number;
  ADVICE_PHRASES: readonly string[];
  paragraphId(item: ItemId, index: number): string;
  aiState(lm: LanguageModelLike | undefined, enabled: boolean): Promise<AiState>;
  getAiEnabled(cache: Cache): Promise<boolean>;
  setAiEnabled(cache: Cache, enabled: boolean): Promise<void>;
  startDownload(lm: LanguageModelLike, onProgress: (fraction: number) => void): Promise<void>;
  checkExplanation(output: string, paragraph: string): Check;
  explanationKey(paragraphText: string): Promise<string>;
  explainParagraphs(lm: LanguageModelLike, paragraphs: { id: string; text: string }[], deps: { cache: Cache; now?: () => number }): Promise<Explanation[] | null>;
}

const opts = untilSource('sidepanel/ai');
const load = () => loadSource<AiModule>('sidepanel/ai');

const answer = (...sentences: string[]) => JSON.stringify({ sentences });

/** A fake LanguageModel. reply(input) gives the model's raw answer, or throws. Records every call. */
function fakeModel(availability: Availability, reply: (input: string) => string | Promise<string> = () => answer('The company added a new risk.')) {
  const log = { availability: 0, create: 0, createOptions: [] as unknown[], availabilityOptions: [] as unknown[], sessions: [] as { prompts: string[]; promptOptions: unknown[]; destroyed: boolean }[] };
  const makeSession = (): SessionLike => {
    const rec = { prompts: [] as string[], promptOptions: [] as unknown[], destroyed: false };
    log.sessions.push(rec);
    return {
      async prompt(input, options) { rec.prompts.push(input); rec.promptOptions.push(options); return reply(input); },
      async clone() { return makeSession(); },
      destroy() { rec.destroyed = true; },
    };
  };
  const lm: LanguageModelLike = {
    async availability(o) { log.availability += 1; log.availabilityOptions.push(o); return availability; },
    async create(o) {
      log.create += 1;
      log.createOptions.push(o);
      if (o?.monitor) {
        const target = new EventTarget();
        o.monitor(target);
        for (const loaded of [0, 0.5, 1]) target.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded }));
      }
      return makeSession();
    },
  };
  return { lm, log };
}

const P1 = { id: 'p-1A-3', text: 'New tariffs on imported steel could raise the cost of the parts we buy, which was $3.7 billion in 2025.' };
const P2 = { id: 'p-1A-7', text: 'Hackers frequently attempt to breach our networks and steal customer records.' };

describe('AI: settings and availability', () => {
  test('paragraph ids name the section and the paragraph position', opts, async () => {
    const { paragraphId } = await load();
    assert.equal(paragraphId('1A', 3), 'p-1A-3');
    assert.equal(paragraphId('7', 0), 'p-7-0');
  });

  test('the switch is on by default and is remembered (IndexedDB, no new permission)', opts, async () => {
    const { getAiEnabled, setAiEnabled } = await load();
    const cache = new MemoryCache();
    assert.equal(await getAiEnabled(cache), true);
    await setAiEnabled(cache, false);
    assert.equal(await getAiEnabled(cache), false);
    await setAiEnabled(cache, true);
    assert.equal(await getAiEnabled(cache), true);
  });

  test('switched off: state "off" and the model is not even asked about availability', opts, async () => {
    const { aiState } = await load();
    const { lm, log } = fakeModel('available');
    assert.equal(await aiState(lm, false), 'off');
    assert.equal(log.availability, 0);
    assert.equal(log.create, 0);
  });

  test('no built-in AI in this browser: state "no-api"', opts, async () => {
    assert.equal(await (await load()).aiState(undefined, true), 'no-api');
  });

  for (const a of ['unavailable', 'downloadable', 'downloading', 'available'] as const) {
    test(`Chrome reports "${a}": the same state, and no download or session is started`, opts, async () => {
      const { lm, log } = fakeModel(a);
      assert.equal(await (await load()).aiState(lm, true), a);
      assert.equal(log.create, 0);
    });
  }

  test('an error while checking availability counts as unavailable', opts, async () => {
    const lm: LanguageModelLike = { availability: async () => { throw new Error('boom'); }, create: async () => { throw new Error('no'); } };
    assert.equal(await (await load()).aiState(lm, true), 'unavailable');
  });

  test('availability is checked for English text', opts, async () => {
    const { lm, log } = fakeModel('available');
    await (await load()).aiState(lm, true);
    assert.match(JSON.stringify(log.availabilityOptions[0]), /"en"/);
  });

  test('the download starts only through startDownload, and reports progress from 0 to 1', opts, async () => {
    const { startDownload } = await load();
    const { lm, log } = fakeModel('downloadable');
    const seen: number[] = [];
    await startDownload(lm, (f) => seen.push(f));
    assert.equal(log.create, 1);
    assert.deepEqual(seen, [0, 0.5, 1]);
  });
});

describe('AI: checking an answer before it is shown', () => {
  test('a good answer: one or two sentences', opts, async () => {
    const { checkExplanation } = await load();
    assert.deepEqual(checkExplanation(answer('Steel tariffs could make parts cost more.'), P1.text), { ok: true, sentences: ['Steel tariffs could make parts cost more.'] });
    const two = checkExplanation(answer('Steel tariffs could make parts cost more.', 'Parts cost $3.7 billion in 2025.'), P1.text);
    assert.equal(two.ok, true);
  });

  const why = async (output: string, paragraph = P1.text) => {
    const r = (await load()).checkExplanation(output, paragraph);
    return r.ok ? 'ok' : r.why;
  };

  test('not the requested JSON: rejected', opts, async () => {
    assert.equal(await why('Steel tariffs could make parts cost more.'), 'not-json');
    assert.equal(await why('{"sentences": "one"}'), 'not-json');
  });

  test('empty: rejected', opts, async () => {
    assert.equal(await why(answer()), 'empty');
    assert.equal(await why(answer('   ')), 'empty');
  });

  test('more than two sentences, or one item holding two sentences: rejected', opts, async () => {
    assert.equal(await why(answer('One idea here.', 'Two ideas here.', 'Three ideas here.')), 'too-many-sentences');
    assert.equal(await why(answer('Steel costs more. Parts cost more.')), 'not-one-sentence');
  });

  test('more than 40 words: rejected', opts, async () => {
    const { AI_MAX_WORDS, AI_MAX_SENTENCES } = await load();
    assert.equal(AI_MAX_WORDS, 40);
    assert.equal(AI_MAX_SENTENCES, 2);
    assert.equal(await why(answer(`${'word '.repeat(41).trim()}.`)), 'too-long');
    assert.equal(await why(answer(`${'word '.repeat(40).trim()}.`)), 'ok');
  });

  test('advice phrases: rejected, in any case', opts, async () => {
    const { ADVICE_PHRASES } = await load();
    for (const p of ['buy the stock', 'sell the stock', 'buy or sell', 'good investment', 'you should', 'investors should', 'recommend', 'price target', 'bullish', 'bearish', 'undervalued', 'overvalued', 'outperform', 'underperform']) {
      assert.ok(ADVICE_PHRASES.includes(p), `ADVICE_PHRASES lists "${p}"`);
    }
    for (const p of ADVICE_PHRASES) {
      assert.equal(await why(answer(`Steel tariffs mean ${p.toUpperCase()} now.`)), 'advice', p);
    }
  });

  test('advice phrases match whole words only', opts, async () => {
    assert.equal(await why(answer('The company recommended nothing new.')), 'ok', '"recommended" is not "recommend"');
  });

  test('a number that is not in the paragraph: rejected; numbers that are in it pass', opts, async () => {
    assert.equal(await why(answer('Parts cost $4.1 billion.')), 'new-number');
    assert.equal(await why(answer('Tariffs rose 25% in 2025.')), 'new-number');
    assert.equal(await why(answer('Parts cost $3.7 billion in 2025.')), 'ok');
  });
});

describe('AI: explaining added paragraphs', () => {
  test('one fresh conversation per paragraph, holding that paragraph only, in English, with the fixed instructions', opts, async () => {
    const { explainParagraphs, AI_SYSTEM_PROMPT } = await load();
    const { lm, log } = fakeModel('available');
    await explainParagraphs(lm, [P1, P2], { cache: new MemoryCache() });
    const prompted = log.sessions.filter((s) => s.prompts.length > 0);
    assert.equal(prompted.length, 2);
    for (const s of log.sessions) assert.ok(s.prompts.length <= 1, 'no conversation sees two paragraphs');
    assert.ok(prompted[0]!.prompts[0]!.includes(P1.text));
    assert.ok(!prompted[0]!.prompts[0]!.includes(P2.text));
    assert.ok(prompted[1]!.prompts[0]!.includes(P2.text));
    assert.match(JSON.stringify(log.createOptions[0]), /"en"/);
    assert.ok(JSON.stringify(log.createOptions[0]).includes(JSON.stringify(AI_SYSTEM_PROMPT)), 'the fixed instructions are the system prompt');
    for (const o of prompted.map((s) => s.promptOptions[0] as { responseConstraint?: unknown })) assert.equal(typeof o?.responseConstraint, 'object');
    for (const s of log.sessions) assert.equal(s.destroyed, true, 'every session is closed');
  });

  test('the fixed instructions ask for plain English, one or two sentences, and no advice', opts, async () => {
    const { AI_SYSTEM_PROMPT } = await load();
    assert.match(AI_SYSTEM_PROMPT, /plain English/i);
    assert.match(AI_SYSTEM_PROMPT, /one or two sentences/i);
    assert.match(AI_SYSTEM_PROMPT, /advice/i);
  });

  test('every sentence links to the paragraph it explains', opts, async () => {
    const { explainParagraphs } = await load();
    const { lm } = fakeModel('available', (input) => (input.includes('Hackers') ? answer('Hackers try to steal records.', 'They attack the networks.') : answer('Steel tariffs could make parts cost more.')));
    const r = (await explainParagraphs(lm, [P1, P2], { cache: new MemoryCache() }))!;
    assert.deepEqual(r.map((e) => e.paragraphId), [P1.id, P2.id]);
    for (const e of r) {
      assert.equal(e.ok, true);
      if (!e.ok) continue;
      assert.ok(e.sentences.length > 0);
      for (const s of e.sentences) assert.equal(s.paragraphId, e.paragraphId);
    }
  });

  test('a rejected answer is not shown and not saved; the other paragraphs still get theirs', opts, async () => {
    const { explainParagraphs } = await load();
    const cache = new MemoryCache();
    const { lm } = fakeModel('available', (input) => (input.includes('Hackers') ? answer('You should sell the stock now.') : answer('Steel tariffs could make parts cost more.')));
    const r = (await explainParagraphs(lm, [P1, P2], { cache }))!;
    assert.equal(r[0]!.ok, true);
    assert.deepEqual(r[1], { paragraphId: P2.id, ok: false, reason: 'rejected' });
    const again = fakeModel('available', () => answer('Hackers try to steal records.'));
    const r2 = (await explainParagraphs(again.lm, [P2], { cache }))!;
    assert.equal(r2[0]!.ok, true, 'asked again: the rejected answer was not saved');
  });

  test('a model error fails that paragraph only', opts, async () => {
    const { explainParagraphs } = await load();
    const { lm } = fakeModel('available', (input) => { if (input.includes('Hackers')) throw new Error('model crashed'); return answer('Steel tariffs could make parts cost more.'); });
    const r = (await explainParagraphs(lm, [P1, P2], { cache: new MemoryCache() }))!;
    assert.equal(r[0]!.ok, true);
    assert.deepEqual(r[1], { paragraphId: P2.id, ok: false, reason: 'failed' });
  });

  test('a paragraph longer than the limit is not sent', opts, async () => {
    const { explainParagraphs, AI_MAX_PARAGRAPH_CHARS } = await load();
    const long = { id: 'p-7-1', text: `Supply costs rose. ${'x'.repeat(AI_MAX_PARAGRAPH_CHARS)}` };
    const { lm, log } = fakeModel('available');
    const r = (await explainParagraphs(lm, [long], { cache: new MemoryCache() }))!;
    assert.deepEqual(r, [{ paragraphId: 'p-7-1', ok: false, reason: 'too-long' }]);
    assert.equal(log.sessions.flatMap((s) => s.prompts).length, 0);
  });

  test('explanations are saved by prompt version and paragraph text; a second request asks the model nothing', opts, async () => {
    const { explainParagraphs, explanationKey, AI_PROMPT_VERSION } = await load();
    const cache = new MemoryCache();
    await explainParagraphs(fakeModel('available').lm, [P1], { cache });
    const second = fakeModel('available');
    const r = (await explainParagraphs(second.lm, [{ ...P1, id: 'p-1A-9' }], { cache }))!;
    assert.equal(second.log.create, 0);
    assert.equal(r[0]!.ok && r[0]!.fromCache, true);
    assert.equal(r[0]!.paragraphId, 'p-1A-9', 'the saved explanation links to the paragraph asked about now');
    const key = await explanationKey(P1.text);
    assert.match(key, new RegExp(`^explanation:${AI_PROMPT_VERSION}:[0-9a-f]{64}$`));
    assert.notEqual(key, await explanationKey(P2.text));
    assert.ok(await cache.get(key));
  });

  for (const a of ['unavailable', 'downloadable', 'downloading'] as const) {
    test(`not available ("${a}"): returns null and never opens a session`, opts, async () => {
      const { explainParagraphs } = await load();
      const { lm, log } = fakeModel(a);
      assert.equal(await explainParagraphs(lm, [P1], { cache: new MemoryCache() }), null);
      assert.equal(log.create, 0);
    });
  }
});
