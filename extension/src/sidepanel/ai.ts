/**
 * Optional plain-English explanations of added paragraphs from Chrome's built-in AI (Prompt API), PLAN.md Phase 4.
 *
 * - Runs in the side panel page only: Chrome offers the Prompt API to windows, not to workers or the service worker.
 * - Nothing runs without a click. Explanations cover added paragraphs only, one paragraph per conversation, and every
 *   sentence carries the id of the paragraph it explains.
 * - An answer is shown only if it passes checkExplanation; a rejected answer is never shown or saved.
 * - Sessions set both topK and temperature, clamped to the ranges Chrome reports, or neither if Chrome can't say.
 * - The status is asked of Chrome every time (never remembered), so a model Chrome deleted brings the download back.
 * - No network code here: Chrome itself downloads the model; the paragraph text never leaves this computer.
 */
import type { Cache } from '../background/cache.ts';
import type { SectionItem } from '../engine/classify.ts';

export type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
export type AiState = 'off' | 'no-api' | Availability;
export type AiView = 'switch-only' | 'notice' | 'download-button' | 'downloading' | 'explain-buttons';

/** The parts of Chrome's LanguageModel that Redline uses (no type package: dependencies need approval). */
export interface AiParams {
  defaultTopK: number;
  maxTopK: number;
  defaultTemperature: number;
  maxTemperature: number;
}
export interface AiSession {
  prompt(input: string, options?: { responseConstraint?: unknown; signal?: AbortSignal }): Promise<string>;
  clone?(): Promise<AiSession>;
  destroy(): void;
}
export interface AiModel {
  availability(options?: unknown): Promise<Availability>;
  create(options?: { monitor?: (m: EventTarget) => void; [k: string]: unknown }): Promise<AiSession>;
  params?(): Promise<AiParams>;
}

export type Explanation =
  | { paragraphId: string; ok: true; sentences: { text: string; paragraphId: string }[]; fromCache: boolean }
  | { paragraphId: string; ok: false; reason: 'too-long' | 'failed' | 'rejected' };

export type Check =
  | { ok: true; sentences: string[] }
  | { ok: false; why: 'not-json' | 'empty' | 'not-one-sentence' | 'too-many-sentences' | 'too-long' | 'advice' | 'new-number' };

/** Part of every saved explanation's key: change it whenever the instructions or checks change. */
export const AI_PROMPT_VERSION = 'phase4-1';
export const AI_MAX_PARAGRAPH_CHARS = 4000;
export const AI_MAX_WORDS = 40;
export const AI_MAX_SENTENCES = 2;
/** Planned sampling values (Nikhil, 2026-12-08: a low temperature), clamped to Chrome's ranges before use. */
export const AI_TEMPERATURE = 0.2;
export const AI_TOP_K = 3;

export const AI_SYSTEM_PROMPT = [
  'You explain one paragraph from a company\'s annual report (Form 10-K) to a reader who is not a finance expert.',
  'Write in plain English, in one or two sentences, at most 40 words in all. Keep the sentences short.',
  'Say only what the paragraph says. Do not add facts, numbers, dates or names that are not in the paragraph.',
  'Do not give investment advice or opinions: never say whether to buy, sell or hold anything, and never judge the stock or the company.',
  'Answer with JSON: {"sentences": ["...", "..."]}.',
].join(' ');

/** Whole words or phrases, in any case. An answer containing one is rejected. */
export const ADVICE_PHRASES: readonly string[] = [
  'buy the stock', 'sell the stock', 'hold the stock', 'buy or sell', 'buy, sell', 'good investment', 'bad investment',
  'investment advice', 'you should', 'investors should', 'shareholders should', 'recommend', 'we recommend',
  'price target', 'bullish', 'bearish', 'undervalued', 'overvalued', 'outperform', 'underperform', 'strong buy',
  'buying opportunity', 'worth buying',
];

const LANGUAGES = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    sentences: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: AI_MAX_SENTENCES },
  },
  required: ['sentences'],
  additionalProperties: false,
};

export function paragraphId(item: SectionItem, index: number): string {
  return `p-${item}-${index}`;
}

// ---- The switch (saved in the same IndexedDB as filings; no new permission) ----

const ENABLED_KEY = 'setting:ai-explanations-enabled';

export async function getAiEnabled(cache: Cache): Promise<boolean> {
  const e = await cache.get(ENABLED_KEY);
  return e ? e.body !== 'false' : true; // on by default; nothing runs without a click
}

export async function setAiEnabled(cache: Cache, enabled: boolean): Promise<void> {
  await cache.put({ key: ENABLED_KEY, body: String(enabled), fetchedAt: Date.now() });
}

// ---- Status and what the panel shows ----

const STATES: readonly Availability[] = ['unavailable', 'downloadable', 'downloading', 'available'];

/** Asks Chrome every time; an error, or an answer Redline doesn't know, counts as unavailable. */
export async function aiState(lm: AiModel | undefined, enabled: boolean): Promise<AiState> {
  if (!enabled) return 'off';
  if (!lm) return 'no-api';
  try {
    const a = await lm.availability(LANGUAGES);
    return STATES.includes(a) ? a : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export function aiView(state: AiState): AiView {
  switch (state) {
    case 'off':
      return 'switch-only';
    case 'no-api':
    case 'unavailable':
      return 'notice';
    case 'downloadable':
      return 'download-button';
    case 'downloading':
      return 'downloading';
    case 'available':
      return 'explain-buttons';
  }
}

// ---- Sampling ----

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/** Both topK and temperature, clamped to Chrome's ranges; neither when the ranges can't be read. */
export function samplingOptions(params: AiParams | null): { topK: number; temperature: number } | Record<string, never> {
  if (!params || !Number.isFinite(params.maxTopK) || !Number.isFinite(params.maxTemperature) || params.maxTopK < 1 || params.maxTemperature < 0) {
    return {};
  }
  return { topK: clamp(AI_TOP_K, 1, Math.floor(params.maxTopK)), temperature: clamp(AI_TEMPERATURE, 0, params.maxTemperature) };
}

async function readParams(lm: AiModel): Promise<AiParams | null> {
  if (typeof lm.params !== 'function') return null;
  try {
    return await lm.params();
  } catch {
    return null;
  }
}

// ---- Download (only ever started by the user's click on the download button) ----

/** Starts Chrome's one-time model download and reports progress as a fraction from 0 to 1. */
export async function startDownload(lm: AiModel, onProgress: (fraction: number) => void): Promise<void> {
  const sampling = samplingOptions(await readParams(lm));
  const session = await lm.create({
    ...LANGUAGES,
    ...sampling,
    monitor(m: EventTarget) {
      m.addEventListener('downloadprogress', (e) => {
        const loaded = (e as Event & { loaded?: unknown }).loaded;
        if (typeof loaded === 'number' && Number.isFinite(loaded)) onProgress(clamp(loaded, 0, 1));
      });
    },
  });
  session.destroy();
}

// ---- Checking an answer ----

const wordRe = (phrase: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu');
const ADVICE_RES = ADVICE_PHRASES.map(wordRe);

/** Abbreviations whose period does not end a sentence. */
const ABBREVIATIONS = /\b(?:U\.S|U\.K|Inc|Co|Corp|Ltd|No|e\.g|i\.e|vs|Mr|Ms|Dr|St)\.$/;

/** True when one item holds more than one sentence: an end mark followed by more text. */
function holdsTwoSentences(item: string): boolean {
  const re = /[.!?]["')\]]*\s+(?=\S)/g;
  for (let m = re.exec(item); m; m = re.exec(item)) {
    const before = item.slice(0, m.index + 1);
    if (!ABBREVIATIONS.test(before)) return true;
  }
  return false;
}

/** Numbers as written, without thousands commas: "$3,700" → "3700", "3.7" → "3.7". */
function numbersIn(text: string): string[] {
  return [...text.matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => {
    const n = m[0];
    // A comma followed by exactly three digits is a thousands separator.
    return /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(n) ? n.replace(/,/g, '') : n;
  });
}

export function checkExplanation(output: string, paragraph: string): Check {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    return { ok: false, why: 'not-json' };
  }
  const list = (parsed as { sentences?: unknown } | null)?.sentences;
  if (typeof parsed !== 'object' || parsed === null || !Array.isArray(list) || !list.every((s) => typeof s === 'string')) {
    return { ok: false, why: 'not-json' };
  }
  const sentences = (list as string[]).map((s) => s.trim().replace(/\s+/g, ' '));
  if (sentences.length === 0 || sentences.some((s) => s === '')) return { ok: false, why: 'empty' };
  if (sentences.length > AI_MAX_SENTENCES) return { ok: false, why: 'too-many-sentences' };
  if (sentences.some(holdsTwoSentences)) return { ok: false, why: 'not-one-sentence' };
  const all = sentences.join(' ');
  if (all.split(/\s+/).filter(Boolean).length > AI_MAX_WORDS) return { ok: false, why: 'too-long' };
  if (ADVICE_RES.some((re) => re.test(all))) return { ok: false, why: 'advice' };
  const known = new Set(numbersIn(paragraph));
  if (numbersIn(all).some((n) => !known.has(n))) return { ok: false, why: 'new-number' };
  return { ok: true, sentences };
}

// ---- Explaining ----

/** Saved explanations are keyed by prompt version and the paragraph text, so each paragraph is explained once. */
export async function explanationKey(paragraphText: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(paragraphText));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `explanation:${AI_PROMPT_VERSION}:${hex}`;
}

async function savedSentences(cache: Cache, key: string): Promise<string[] | null> {
  try {
    const e = await cache.get(key);
    if (!e) return null;
    const s = (JSON.parse(e.body) as { sentences?: unknown }).sentences;
    return Array.isArray(s) && s.length > 0 && s.every((x) => typeof x === 'string') ? (s as string[]) : null;
  } catch {
    return null;
  }
}

function promptFor(text: string): string {
  return `Explain this paragraph from the annual report:\n\n"""\n${text}\n"""`;
}

/**
 * Explains added paragraphs, each in its own fresh conversation. Returns null, asking the model nothing, unless Chrome
 * reports the model available. Saved explanations are reused without asking the model.
 */
export async function explainParagraphs(
  lm: AiModel,
  paragraphs: { id: string; text: string }[],
  deps: { cache: Cache; now?: () => number },
): Promise<Explanation[] | null> {
  if ((await aiState(lm, true)) !== 'available') return null;
  const now = deps.now ?? Date.now;

  // One conversation per paragraph: a clone of a session that holds only the fixed instructions, or a new session
  // when Chrome can't clone. A model that fails to start fails the remaining paragraphs without asking again.
  const createSession = async (): Promise<AiSession> =>
    lm.create({ ...LANGUAGES, ...samplingOptions(await readParams(lm)), initialPrompts: [{ role: 'system', content: AI_SYSTEM_PROMPT }] });
  let base: AiSession | null = null;
  let startFailed = false;
  const openConversation = async (): Promise<AiSession> => {
    if (startFailed) throw new Error('the model could not start');
    try {
      if (!base) base = await createSession();
      const b: AiSession = base;
      if (typeof b.clone === 'function') return await b.clone();
      // No clone: every paragraph gets a new session; the base session is never prompted.
      return await createSession();
    } catch (e) {
      startFailed = true;
      throw e;
    }
  };

  const out: Explanation[] = [];
  try {
    for (const p of paragraphs) {
      if (p.text.length > AI_MAX_PARAGRAPH_CHARS) {
        out.push({ paragraphId: p.id, ok: false, reason: 'too-long' });
        continue;
      }
      const key = await explanationKey(p.text);
      const saved = await savedSentences(deps.cache, key);
      if (saved) {
        out.push({ paragraphId: p.id, ok: true, sentences: saved.map((text) => ({ text, paragraphId: p.id })), fromCache: true });
        continue;
      }
      let session: AiSession | null = null;
      try {
        session = await openConversation();
        const raw = await session.prompt(promptFor(p.text), { responseConstraint: RESPONSE_SCHEMA });
        const check = checkExplanation(raw, p.text);
        if (!check.ok) {
          out.push({ paragraphId: p.id, ok: false, reason: 'rejected' });
          continue;
        }
        await deps.cache.put({ key, body: JSON.stringify({ sentences: check.sentences }), fetchedAt: now() });
        out.push({ paragraphId: p.id, ok: true, sentences: check.sentences.map((text) => ({ text, paragraphId: p.id })), fromCache: false });
      } catch {
        out.push({ paragraphId: p.id, ok: false, reason: 'failed' });
      } finally {
        if (session && session !== base) session.destroy();
      }
    }
  } finally {
    (base as AiSession | null)?.destroy();
  }
  return out;
}
