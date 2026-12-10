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
 *   - Stage 2 decisions (Nikhil, 2026-12-08, PLAN.md "Phase 4 Stage 2 decisions"): every session sets both topK and
 *     temperature, read from LanguageModel.params() and clamped to the allowed ranges, with a low temperature; the
 *     status is asked of Chrome every time, so if Chrome deletes the model (low disk space) and reports "downloadable"
 *     again, the download button comes back.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { IndexedDbCache, MemoryCache, type Cache } from '../../extension/src/background/cache.ts';
import { loadSource, untilSource, type ItemId } from '../support/engine.ts';

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
type AiState = 'off' | 'no-api' | Availability;
/** What the panel shows for the built-in AI: only the switch, the one notice, the download button, a progress bar, or Explain buttons. */
type AiView = 'switch-only' | 'notice' | 'download-button' | 'downloading' | 'explain-buttons';
/** LanguageModel.params(), which Chrome offers to extensions only. */
interface ParamsLike { defaultTopK: number; maxTopK: number; defaultTemperature: number; maxTemperature: number }
interface SessionLike {
  prompt(input: string, options?: { responseConstraint?: unknown; signal?: AbortSignal }): Promise<string>;
  clone?(): Promise<SessionLike>;
  destroy(): void;
}
interface LanguageModelLike {
  availability(options?: unknown): Promise<Availability>;
  create(options?: { monitor?: (m: EventTarget) => void; [k: string]: unknown }): Promise<SessionLike>;
  params?(): Promise<ParamsLike>;
}
type Explanation =
  | { paragraphId: string; ok: true; sentences: { text: string; paragraphId: string }[]; fromCache: boolean }
  | { paragraphId: string; ok: false; reason: 'too-long' | 'failed' | 'rejected' };
/** What happened to one paragraph, for the console line that shows where an Explain click's time went. */
interface ExplainInfo { askedModel: boolean; why?: string; ms: number }
interface SectionDeps { cache: Cache; show: (e: Explanation, info: ExplainInfo) => void; now?: () => number }
type Check =
  | { ok: true; sentences: string[] }
  | { ok: false; why: 'not-json' | 'empty' | 'not-one-sentence' | 'too-many-sentences' | 'too-long' | 'advice' | 'first-person' | 'new-number' };
interface AiModule {
  AI_PROMPT_VERSION: string;
  AI_SYSTEM_PROMPT: string;
  AI_MAX_PARAGRAPH_CHARS: number;
  AI_MAX_WORDS: number;
  AI_MAX_SENTENCES: number;
  ADVICE_PHRASES: readonly string[];
  /** The planned sampling values, before clamping. */
  AI_TEMPERATURE: number;
  AI_TOP_K: number;
  /** Both topK and temperature, clamped to Chrome's ranges; neither when the ranges can't be read. */
  samplingOptions(params: ParamsLike | null): { topK: number; temperature: number } | Record<string, never>;
  aiView(state: AiState): AiView;
  paragraphId(item: ItemId, index: number): string;
  aiState(lm: LanguageModelLike | undefined, enabled: boolean): Promise<AiState>;
  getAiEnabled(cache: Cache): Promise<boolean>;
  setAiEnabled(cache: Cache, enabled: boolean): Promise<void>;
  startDownload(lm: LanguageModelLike, onProgress: (fraction: number) => void): Promise<void>;
  checkExplanation(output: string, paragraph: string): Check;
  /** An Explain click: saved explanations and earlier failures are shown without the model; new paragraphs are sent. */
  explainSection(lm: LanguageModelLike, paragraphs: { id: string; text: string }[], deps: SectionDeps): Promise<'done' | 'unavailable'>;
  /** The "Try again" button of one failed or rejected paragraph. */
  tryAgain(lm: LanguageModelLike, paragraph: { id: string; text: string }, deps: SectionDeps): Promise<'done' | 'unavailable'>;
  explanationKey(paragraphText: string): Promise<string>;
  explainParagraphs(
    lm: LanguageModelLike,
    paragraphs: { id: string; text: string }[],
    deps: { cache: Cache; now?: () => number; onEach?: (e: Explanation, info: ExplainInfo) => void },
  ): Promise<Explanation[] | null>;
}

const opts = untilSource('sidepanel/ai');
const load = () => loadSource<AiModule>('sidepanel/ai');

const answer = (...sentences: string[]) => JSON.stringify({ sentences });

const PARAMS: ParamsLike = { defaultTopK: 3, maxTopK: 8, defaultTemperature: 1, maxTemperature: 2 };

/**
 * A fake LanguageModel. reply(input) gives the model's raw answer, or throws. Records every call.
 * availability is the status Chrome reports until the test changes it with setAvailability (as when Chrome deletes the model).
 * params: the ranges params() reports; null leaves params() out; 'throws' makes it throw.
 */
function fakeModel(
  availability: Availability,
  reply: (input: string) => string | Promise<string> = () => answer('The company added a new risk.'),
  params: ParamsLike | null | 'throws' = PARAMS,
) {
  let status = availability;
  const setAvailability = (a: Availability) => { status = a; };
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
    async availability(o) { log.availability += 1; log.availabilityOptions.push(o); return status; },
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
  if (params === 'throws') lm.params = async () => { throw new Error('no params'); };
  else if (params) lm.params = async () => params;
  return { lm, log, setAvailability };
}

const hasBothOrNeither = (o: unknown) => {
  const r = (o ?? {}) as Record<string, unknown>;
  return ('topK' in r) === ('temperature' in r);
};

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

describe('AI: sampling settings (topK and temperature)', () => {
  test('the planned values are a low temperature (0.2) and a small topK (3)', opts, async () => {
    const { AI_TEMPERATURE, AI_TOP_K } = await load();
    assert.equal(AI_TEMPERATURE, 0.2);
    assert.equal(AI_TOP_K, 3);
  });

  test('within Chrome\'s ranges: both values are used as planned', opts, async () => {
    assert.deepEqual((await load()).samplingOptions(PARAMS), { topK: 3, temperature: 0.2 });
  });

  test('clamped to the ranges Chrome reports', opts, async () => {
    const { samplingOptions } = await load();
    assert.deepEqual(samplingOptions({ ...PARAMS, maxTopK: 2, maxTemperature: 0.1 }), { topK: 2, temperature: 0.1 });
    assert.deepEqual(samplingOptions({ ...PARAMS, maxTopK: 1, maxTemperature: 0 }), { topK: 1, temperature: 0 });
  });

  test('ranges unknown: neither value is set (extensions must set both or neither)', opts, async () => {
    assert.deepEqual((await load()).samplingOptions(null), {});
  });

  test('every explanation session sets both values, read from params() and clamped', opts, async () => {
    const { explainParagraphs } = await load();
    const { lm, log } = fakeModel('available', undefined, { ...PARAMS, maxTopK: 2 });
    await explainParagraphs(lm, [P1, P2], { cache: new MemoryCache() });
    assert.ok(log.createOptions.length > 0);
    for (const o of log.createOptions) {
      const r = o as { topK?: unknown; temperature?: unknown };
      assert.equal(r.topK, 2);
      assert.equal(r.temperature, 0.2);
    }
  });

  for (const p of [null, 'throws'] as const) {
    test(`params() ${p === null ? 'missing' : 'failing'}: explanations still work, with neither value set`, opts, async () => {
      const { explainParagraphs } = await load();
      const { lm, log } = fakeModel('available', undefined, p);
      const r = (await explainParagraphs(lm, [P1], { cache: new MemoryCache() }))!;
      assert.equal(r[0]!.ok, true);
      for (const o of log.createOptions) {
        assert.equal('topK' in (o as object), false);
        assert.equal('temperature' in (o as object), false);
      }
    });
  }

  test('the download session also sets both or neither', opts, async () => {
    const { startDownload } = await load();
    const { lm, log } = fakeModel('downloadable');
    await startDownload(lm, () => {});
    for (const o of log.createOptions) assert.ok(hasBothOrNeither(o), JSON.stringify(o));
  });
});

describe('AI: what the panel offers in each state', () => {
  test('off: only the switch; unavailable or no built-in AI: the notice; downloadable: the download button; downloading: progress; available: Explain buttons', opts, async () => {
    const { aiView } = await load();
    assert.equal(aiView('off'), 'switch-only');
    assert.equal(aiView('no-api'), 'notice');
    assert.equal(aiView('unavailable'), 'notice');
    assert.equal(aiView('downloadable'), 'download-button');
    assert.equal(aiView('downloading'), 'downloading');
    assert.equal(aiView('available'), 'explain-buttons');
  });

  test('model deleted by Chrome (low disk space): the status goes back to "downloadable" and the download button comes back', opts, async () => {
    const { aiState, aiView, startDownload, explainParagraphs } = await load();
    const { lm, log, setAvailability } = fakeModel('downloadable');
    assert.equal(aiView(await aiState(lm, true)), 'download-button');
    await startDownload(lm, () => {});
    setAvailability('available'); // the download finished
    assert.equal(aiView(await aiState(lm, true)), 'explain-buttons');
    setAvailability('downloadable'); // Chrome deleted the model because free space was low
    const sessionsBefore = log.create;
    assert.equal(aiView(await aiState(lm, true)), 'download-button', 'Chrome is asked again; an earlier "available" is not remembered');
    assert.equal(await explainParagraphs(lm, [P1], { cache: new MemoryCache() }), null, 'no Explain while the model is gone');
    assert.equal(log.create, sessionsBefore, 'no session is opened for an explanation while the model is gone');
    await startDownload(lm, () => {});
    assert.equal(log.create, sessionsBefore + 1, 'the download can be started again');
  });
});

describe('AI: third person only (Nikhil, 2026-12-10: the model wrote "We compete…", "our revenue")', () => {
  const why = async (sentence: string) => {
    const r = (await load()).checkExplanation(answer(sentence), P1.text);
    return r.ok ? 'ok' : r.why;
  };

  test('an answer in the first person is rejected', opts, async () => {
    for (const sentence of [
      'We compete with other AI companies.',
      'Tariffs could affect our revenue.',
      'Steel tariffs could hurt us.',
      'We may have to protect ourselves from tariffs.',
      'I think steel tariffs raise costs.',
      'In my reading, steel tariffs raise costs.',
      'OUR costs could rise.',
      'Steel tariffs raise costs for We the company.',
    ]) {
      assert.equal(await why(sentence), 'first-person', sentence);
    }
  });

  test('voice rule (Nikhil, 2026-12-10): we, our, ours, ourselves, my, me in any case; "us" only in lower case; "I" only as a capital standing alone', opts, async () => {
    for (const sentence of [
      'We expect higher costs from tariffs.',
      'Tariffs could raise our costs.',
      'Tariffs could hurt us.',
      'I think tariffs raise costs.',
      'The higher costs are ours.',
      'Tariffs could hurt me.',
      'MY costs could rise.',
      'Ourselves aside, tariffs raise costs.',
      'Tariffs, I believe, raise costs.',
      'Tariffs raise costs, so I’m worried.',
    ]) {
      assert.equal(await why(sentence), 'first-person', sentence);
    }
    for (const sentence of [
      'US tariffs could raise the cost of parts.',
      'The US and China raised tariffs on each other.',
      'Tariffs, i.e. taxes on imports, could raise costs.',
      'I.e., tariffs on imports could raise costs.',
      'The filing names J. I. Smith as a steel supplier.',
    ]) {
      assert.equal(await why(sentence), 'ok', sentence);
    }
  });

  test('whole words only: words that contain them still pass', opts, async () => {
    for (const sentence of ['Steel tariffs could weigh on the business.', 'Steel tariffs could raise costs for users of its products.', 'Steel tariffs could raise costs in its own iPhone factories.']) {
      assert.equal(await why(sentence), 'ok', sentence);
    }
  });

  test('the instructions say to write in the third person about "the company", never "we" or "our"', opts, async () => {
    const { AI_SYSTEM_PROMPT } = await load();
    assert.match(AI_SYSTEM_PROMPT, /third person/i);
    assert.match(AI_SYSTEM_PROMPT, /"the company"/i);
    assert.match(AI_SYSTEM_PROMPT, /never[^.]*"we"[^.]*"our"/i);
  });

  test('a fake-model answer containing "our" is rejected, not saved, and the panel shows the fallback', opts, async () => {
    const { explainParagraphs } = await load();
    const text = (await loadSource<{ explainFailedText(r: 'failed' | 'rejected'): string }>('sidepanel/panel-text'));
    const cache = new MemoryCache();
    const { lm } = fakeModel('available', () => answer('Tariffs could raise our costs.'));
    const r = (await explainParagraphs(lm, [P1], { cache }))!;
    assert.deepEqual(r, [{ paragraphId: P1.id, ok: false, reason: 'rejected' }]);
    assert.equal(text.explainFailedText('rejected'), 'Redline couldn’t explain this paragraph. The paragraph itself is shown above.');
    const again = fakeModel('available', () => answer('Steel tariffs could make parts cost more.'));
    assert.equal((await explainParagraphs(again.lm, [P1], { cache }))![0]!.ok, true, 'asked again, the model is used: nothing was saved');
  });

  test('explanations saved under the earlier instructions (phase4-1) are not reused: the paragraph is explained again', opts, async () => {
    const { explainParagraphs, AI_PROMPT_VERSION } = await load();
    assert.notEqual(AI_PROMPT_VERSION, 'phase4-1');
    const cache = new MemoryCache();
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(P1.text));
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    await cache.put({ key: `explanation:phase4-1:${hex}`, body: JSON.stringify({ sentences: ['We face higher steel costs.'] }), fetchedAt: 1 });
    const { lm, log } = fakeModel('available', () => answer('Steel tariffs could make parts cost more.'));
    const r = (await explainParagraphs(lm, [P1], { cache }))!;
    assert.equal(log.create, 1, 'the model is asked');
    assert.equal(r[0]!.ok && r[0]!.fromCache, false);
    assert.deepEqual(r[0]!.ok && r[0]!.sentences.map((x) => x.text), ['Steel tariffs could make parts cost more.']);
  });
});

describe('AI: saved explanations come back with zero model calls (Nikhil, 2026-12-10: step 13 took 2 minutes)', () => {
  // The panel keeps settings and explanations in the same IndexedDB as filings. Closing and reopening the panel is a
  // new page: a new IndexedDbCache on the same database.
  const SECTION = [P1, P2, { id: 'p-1A-9', text: 'The Company relies on third-party cloud providers for compute capacity.' }];
  const reply = (input: string) =>
    input.includes('Hackers') ? answer('Hackers try to steal records.') : input.includes('cloud') ? answer('The company rents computing power from other firms.') : answer('Steel tariffs could make parts cost more.');
  const shown = (r: Explanation[] | null) => r!.map((e) => (e.ok ? e.sentences.map((x) => x.text) : e.reason));

  test('panel closed and reopened on the same comparison: Explain again asks the model nothing and shows the saved text', opts, async () => {
    const { explainParagraphs } = await load();
    const db = new IDBFactory();
    const first = fakeModel('available', reply);
    const r1 = await explainParagraphs(first.lm, SECTION, { cache: new IndexedDbCache(db) });
    assert.equal(first.log.sessions.flatMap((x) => x.prompts).length, 3);

    const reopened = new IndexedDbCache(db); // the panel was closed and opened again
    const second = fakeModel('available', reply);
    const r2 = await explainParagraphs(second.lm, SECTION, { cache: reopened });
    assert.equal(second.log.create, 0, 'no session was opened');
    assert.equal(second.log.sessions.flatMap((x) => x.prompts).length, 0, 'the model was called zero times');
    assert.deepEqual(shown(r2), shown(r1), 'the saved text is shown');
    for (const e of r2!) assert.equal(e.ok && e.fromCache, true);
  });

  test('Explain clicked twice without reopening: the second click asks the model nothing', opts, async () => {
    const { explainParagraphs } = await load();
    const cache = new IndexedDbCache(new IDBFactory());
    const { lm, log } = fakeModel('available', reply);
    const r1 = await explainParagraphs(lm, SECTION, { cache });
    const promptsAfterFirst = log.sessions.flatMap((x) => x.prompts).length;
    const createsAfterFirst = log.create;
    const r2 = await explainParagraphs(lm, SECTION, { cache });
    assert.equal(log.create, createsAfterFirst, 'no session was opened');
    assert.equal(log.sessions.flatMap((x) => x.prompts).length, promptsAfterFirst, 'the model was called zero times');
    assert.deepEqual(shown(r2), shown(r1));
  });

  test('only failed or rejected paragraphs are tried again; successful ones are never regenerated', opts, async () => {
    const { explainParagraphs } = await load();
    const cache = new IndexedDbCache(new IDBFactory());
    const bad = fakeModel('available', (input) => (input.includes('Hackers') ? answer('You should sell the stock.') : reply(input)));
    const r1 = (await explainParagraphs(bad.lm, SECTION, { cache }))!;
    assert.deepEqual(r1.map((e) => e.ok), [true, false, true]);
    const second = fakeModel('available', reply);
    const r2 = (await explainParagraphs(second.lm, SECTION, { cache }))!;
    const prompts = second.log.sessions.flatMap((x) => x.prompts);
    assert.equal(prompts.length, 1, 'only the rejected paragraph is sent again');
    assert.ok(prompts[0]!.includes(P2.text));
    assert.deepEqual(r2.map((e) => e.ok && e.fromCache), [true, false, true]);
    assert.equal(r2[1]!.ok, true);
  });
});

describe('AI: a report of each paragraph, for diagnosing slow or failed explanations in Chrome', () => {
  test('onEach reports every paragraph in order: saved or sent to the model, why an answer was rejected, and the time taken', opts, async () => {
    const { explainParagraphs, AI_MAX_PARAGRAPH_CHARS } = await load();
    const cache = new MemoryCache();
    const LONG = { id: 'p-7-1', text: 'x'.repeat(AI_MAX_PARAGRAPH_CHARS + 1) };
    await explainParagraphs(fakeModel('available').lm, [P1], { cache });
    let t = 0;
    const seen: [string, boolean, string | undefined, number][] = [];
    const { lm } = fakeModel('available', () => answer('Tariffs could raise our costs.'));
    await explainParagraphs(lm, [P1, P2, LONG], {
      cache,
      now: () => (t += 5),
      onEach: (e, info) => seen.push([e.paragraphId, info.askedModel, info.why, info.ms]),
    });
    assert.deepEqual(seen.map(([id, asked, why]) => [id, asked, why]), [
      [P1.id, false, undefined], // saved
      [P2.id, true, 'first-person'], // sent, answer rejected
      ['p-7-1', false, undefined], // too long to send
    ]);
    for (const [, , , ms] of seen) assert.ok(ms >= 0);
  });
});

describe('AI: Explain clicks and Try again (Nikhil, 2026-12-10)', () => {
  const P3 = { id: 'p-1A-9', text: 'The Company relies on third-party cloud providers for compute capacity.' };
  const SECTION = [P1, P2, P3];
  const good = (input: string) =>
    input.includes('Hackers') ? answer('Hackers try to steal records.') : input.includes('cloud') ? answer('The company rents computing power from other firms.') : answer('Steel tariffs could make parts cost more.');
  const rejectHackers = (input: string) => (input.includes('Hackers') ? answer('You should sell the stock.') : good(input));
  const prompts = (log: ReturnType<typeof fakeModel>['log']) => log.sessions.flatMap((x) => x.prompts);
  const collect = () => {
    const shown: Explanation[] = [];
    return { shown, show: (e: Explanation) => shown.push(e) };
  };

  test('(a) each explanation is shown as soon as its answer passes the checks, before later paragraphs finish', opts, async () => {
    const { explainSection } = await load();
    let releaseHackers!: () => void;
    const hackersAnswered = new Promise<void>((r) => (releaseHackers = r));
    const { lm } = fakeModel('available', async (input) => {
      if (input.includes('Hackers')) await hackersAnswered;
      return good(input);
    });
    const { shown, show } = collect();
    const running = explainSection(lm, SECTION, { cache: new MemoryCache(), show });
    for (let i = 0; i < 50 && shown.length === 0; i++) await new Promise((r) => setImmediate(r));
    assert.deepEqual(shown.map((e) => [e.paragraphId, e.ok]), [[P1.id, true]], 'P1 is shown while P2 is still being explained');
    releaseHackers();
    assert.equal(await running, 'done');
    assert.deepEqual(shown.map((e) => [e.paragraphId, e.ok]), [[P1.id, true], [P2.id, true], [P3.id, true]]);
  });

  test('(b) a failed or rejected paragraph is not tried again by a later Explain click, even after the panel is reopened; it shows the fallback', opts, async () => {
    const { explainSection } = await load();
    const db = new IDBFactory();
    const first = fakeModel('available', rejectHackers);
    await explainSection(first.lm, SECTION, { cache: new IndexedDbCache(db), show: () => {} });

    for (const cache of [new IndexedDbCache(db), new IndexedDbCache(db)]) {
      const second = fakeModel('available', good);
      const { shown, show } = collect();
      assert.equal(await explainSection(second.lm, SECTION, { cache, show }), 'done');
      assert.equal(prompts(second.log).length, 0, 'the rejected paragraph is not sent again');
      assert.deepEqual(
        shown.map((e) => (e.ok ? [e.paragraphId, 'ok'] : [e.paragraphId, e.reason])),
        [[P1.id, 'ok'], [P2.id, 'rejected'], [P3.id, 'ok']],
      );
    }

    const failing = fakeModel('available', (input) => { if (input.includes('cloud')) throw new Error('model crashed'); return good(input); });
    const cache = new MemoryCache();
    await explainSection(failing.lm, SECTION, { cache, show: () => {} });
    const later = fakeModel('available', good);
    const { shown, show } = collect();
    await explainSection(later.lm, SECTION, { cache, show });
    assert.equal(prompts(later.log).length, 0, 'the failed paragraph is not sent again');
    assert.deepEqual(shown.find((e) => e.paragraphId === P3.id), { paragraphId: P3.id, ok: false, reason: 'failed' });
  });

  test('(c) Explain again after a full run: zero model calls, not even a status check, and the saved text is shown', opts, async () => {
    const { explainSection } = await load();
    const cache = new IndexedDbCache(new IDBFactory());
    const first = collect();
    await explainSection(fakeModel('available', good).lm, SECTION, { cache, show: first.show });
    const again = fakeModel('available', good);
    const second = collect();
    assert.equal(await explainSection(again.lm, SECTION, { cache, show: second.show }), 'done');
    assert.equal(again.log.availability, 0);
    assert.equal(again.log.create, 0);
    assert.equal(prompts(again.log).length, 0);
    const text = (es: Explanation[]) => es.map((e) => (e.ok ? e.sentences.map((x) => x.text) : e.reason));
    assert.deepEqual(text(second.shown), text(first.shown));
    for (const e of second.shown) assert.equal(e.ok && e.fromCache, true);
  });

  test('(d) Try again sends only that paragraph; once it succeeds, Explain shows it from the saved explanations', opts, async () => {
    const { explainSection, tryAgain } = await load();
    const cache = new MemoryCache();
    await explainSection(fakeModel('available', rejectHackers).lm, SECTION, { cache, show: () => {} });
    const retry = fakeModel('available', good);
    const { shown, show } = collect();
    assert.equal(await tryAgain(retry.lm, P2, { cache, show }), 'done');
    assert.equal(prompts(retry.log).length, 1);
    assert.ok(prompts(retry.log)[0]!.includes(P2.text));
    assert.deepEqual(shown.map((e) => [e.paragraphId, e.ok]), [[P2.id, true]]);

    const after = fakeModel('available', good);
    const later = collect();
    await explainSection(after.lm, SECTION, { cache, show: later.show });
    assert.equal(prompts(after.log).length, 0);
    assert.deepEqual(later.shown.map((e) => [e.paragraphId, e.ok]), [[P1.id, true], [P2.id, true], [P3.id, true]]);
  });

  test('Try again rejected again: the fallback stays, and the next Explain still does not send it', opts, async () => {
    const { explainSection, tryAgain } = await load();
    const cache = new MemoryCache();
    await explainSection(fakeModel('available', rejectHackers).lm, SECTION, { cache, show: () => {} });
    const { shown, show } = collect();
    await tryAgain(fakeModel('available', rejectHackers).lm, P2, { cache, show });
    assert.deepEqual(shown, [{ paragraphId: P2.id, ok: false, reason: 'rejected' }]);
    const after = fakeModel('available', good);
    await explainSection(after.lm, SECTION, { cache, show: () => {} });
    assert.equal(prompts(after.log).length, 0);
  });

  test('model gone when new paragraphs need it: "unavailable", and the saved ones are still shown', opts, async () => {
    const { explainSection } = await load();
    const cache = new MemoryCache();
    await explainSection(fakeModel('available', good).lm, [P1], { cache, show: () => {} });
    const gone = fakeModel('downloadable', good);
    const { shown, show } = collect();
    assert.equal(await explainSection(gone.lm, SECTION, { cache, show }), 'unavailable');
    assert.equal(gone.log.create, 0);
    assert.deepEqual(shown.map((e) => e.paragraphId), [P1.id]);
  });
});
