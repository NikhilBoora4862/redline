/**
 * Side panel: compare a company's latest 10-K with last year's, section by section.
 * Filing text is untrusted and is only ever set as plain text (textContent, text nodes), never as HTML.
 */
import { IndexedDbCache } from '../background/cache.ts';
import type { SectionItem } from '../engine/classify.ts';
import type { DisplayParagraph, SectionComparison } from '../engine/compare.ts';
import { displayName, messages } from '../shared/messages.ts';
import type { CompareRequest, CompareResponse, Filing, PanelShowRequest } from '../shared/types.ts';
import { filingDocumentUrl } from '../shared/urls.ts';
import {
  aiDownloadingText,
  aiDownloadText,
  aiNoticeText,
  aiSwitchText,
  AI_DOWNLOAD_BUTTON,
  AI_LABEL,
  EXPLAINING_TEXT,
  explainButtonText,
  explainFailedText,
  explainTooLongText,
  NOT_ADVICE,
  SOURCE_LINK_TEXT,
  TRY_AGAIN_TEXT,
  countsText,
  flaggedText,
  foldedUnderUnchanged,
  headerText,
  paragraphLabels,
  scoreText,
  sectionStateText,
  sectionTitle,
  TOPICS_LABEL,
  topicTagText,
} from './panel-text.ts';
import {
  aiState,
  aiView,
  explainSection,
  getAiEnabled,
  paragraphId,
  setAiEnabled,
  startDownload,
  tryAgain,
  type AiModel,
  type AiState,
  type AiView,
  type ExplainInfo,
  type Explanation,
} from './ai.ts';

const form = document.getElementById('compare-form') as HTMLFormElement;
const input = document.getElementById('ticker') as HTMLInputElement;
const go = document.getElementById('go') as HTMLButtonElement;
const result = document.getElementById('result') as HTMLElement;
const timing = document.getElementById('timing') as HTMLElement;

(document.getElementById('not-advice') as HTMLElement).textContent = NOT_ADVICE;
(document.getElementById('version') as HTMLElement).textContent = chrome.runtime.getManifest().version;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

function link(text: string, href: string): HTMLAnchorElement {
  const a = el('a', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function paragraphBody(p: DisplayParagraph): HTMLElement {
  const body = el('div');
  if (p.diff) {
    for (const part of p.diff) {
      if (part.op === 'equal') body.append(document.createTextNode(part.text));
      else body.append(el(part.op === 'delete' ? 'del' : 'ins', part.text));
    }
  } else if (p.kind === 'deleted') {
    body.append(el('del', p.oldText ?? ''));
  } else if (p.kind === 'added') {
    body.append(el('ins', p.newText ?? ''));
  } else {
    body.append(document.createTextNode(p.newText ?? p.oldText ?? ''));
  }
  return body;
}

function paragraph(p: DisplayParagraph, id: string): HTMLElement {
  const box = el('div', undefined, `para ${p.kind}`);
  box.id = id; // the target of an explanation's "source paragraph" link
  box.tabIndex = -1;
  const labels = paragraphLabels(p);
  if (labels.length) {
    const row = el('div', undefined, 'labels');
    for (const l of labels) row.append(el('span', l, 'label'));
    box.append(row);
  }
  // Phase 4 topic tags: only added paragraphs and the paragraphs of a New section have them.
  if (p.topics && p.topics.length) {
    const tags = el('div', undefined, 'topics');
    tags.append(el('span', TOPICS_LABEL, 'topics-label'));
    for (const t of p.topics) tags.append(el('span', topicTagText(t), 'topic'));
    box.append(tags);
  }
  box.append(paragraphBody(p));
  // An explanation already shown stays with its paragraph when the list is redrawn.
  const shown = shownExplanations.get(id);
  if (shown) box.append(shown);
  return box;
}

function sectionCard(s: SectionComparison, company: string, currentReportDate: string): HTMLElement {
  const card = el('section', undefined, 'card');
  card.append(el('h2', sectionTitle(s.item)));
  if (s.state !== 'compared') {
    card.append(el('p', sectionStateText(s.state, { company, item: s.item, currentReportDate, pointerText: s.pointerText })));
    s.paragraphs.forEach((p, i) => card.append(paragraph(p, paragraphId(s.item, i))));
    return card;
  }
  card.append(el('p', scoreText(s.score!, s.similarity!), 'score'));
  card.append(el('p', countsText(s.counts!), 'counts'));

  // Explanations cover added paragraphs only (not the paragraphs of a New section).
  const added = s.paragraphs.flatMap((p, i) => (p.kind === 'added' && p.newText ? [{ id: paragraphId(s.item, i), text: p.newText }] : []));
  if (added.length > 0) {
    const slot = el('div', undefined, 'ai-slot');
    card.append(slot);
    const entry = { slot, item: s.item, added };
    slots.push(entry);
    drawSlot(entry);
  }

  const list = el('div');
  const folded = s.paragraphs.filter(foldedUnderUnchanged).length;
  let showAll = false;
  const draw = () => {
    // Folded paragraphs are only drawn when asked for, which keeps long sections fast.
    list.replaceChildren(
      ...s.paragraphs.flatMap((p, i) => (showAll || !foldedUnderUnchanged(p) ? [paragraph(p, paragraphId(s.item, i))] : [])),
    );
  };
  draw();
  card.append(list);
  if (folded > 0) {
    const toggle = el('button', `Show ${folded} unchanged paragraph${folded === 1 ? '' : 's'}`, 'toggle');
    toggle.type = 'button';
    toggle.addEventListener('click', () => {
      showAll = !showAll;
      toggle.textContent = showAll ? `Hide ${folded} unchanged paragraph${folded === 1 ? '' : 's'}` : `Show ${folded} unchanged paragraph${folded === 1 ? '' : 's'}`;
      draw();
    });
    card.append(toggle);
  }
  return card;
}

function reportLinks(cik: number, current: Filing, prior: Filing): HTMLElement {
  const p = el('p', undefined, 'small');
  p.append(link('This year’s report on SEC.gov', filingDocumentUrl(cik, current)), document.createTextNode(' · '), link('Last year’s report on SEC.gov', filingDocumentUrl(cik, prior)));
  return p;
}

function render(r: CompareResponse): void {
  result.replaceChildren();
  slots = [];
  shownExplanations.clear();
  if (!r.ok) {
    result.append(el('p', r.message, 'message'));
    return;
  }
  if (r.kind === 'no-pair') {
    if (r.result.company) result.append(el('h2', `${displayName(r.result.company.name)} (${r.result.ticker})`));
    result.append(el('p', r.result.message, 'message'));
  } else {
    const { company, current, prior, notes } = r.match;
    const name = displayName(company.name);
    result.append(el('p', headerText(name, current.reportDate, prior.reportDate), 'header-line'));
    result.append(reportLinks(company.cik, current, prior));
    for (const n of notes) result.append(el('p', n.text, 'note'));
    if (r.comparison.kind === 'flagged') {
      result.append(el('p', flaggedText(name, r.comparison.which, current.reportDate, prior.reportDate), 'message'));
    } else {
      for (const s of Object.values(r.comparison.sections)) result.append(sectionCard(s, name, current.reportDate));
    }
  }
  if (r.stale) result.append(el('p', messages.staleNote(), 'note'));
  // Status re-check 1 of 3: every time a comparison is shown, ask Chrome again.
  if (r.ok && r.kind === 'comparison') void refreshAi();
}

// ---- Chrome's built-in AI: optional plain-English explanations of added paragraphs (PLAN.md Phase 4) ----
// Nothing runs without a click. The status is asked of Chrome again (never remembered) each time a comparison is
// shown, when the panel becomes visible again, and when an Explain click finds the model gone; the panel also asks
// once when it opens and whenever the switch is turned on.

const aiStatus = document.getElementById('ai-status') as HTMLElement;
const aiSwitch = document.getElementById('ai-switch') as HTMLButtonElement;
const languageModel = (globalThis as { LanguageModel?: AiModel }).LanguageModel;
const store = new IndexedDbCache();

interface ExplainSlot {
  slot: HTMLElement;
  item: SectionItem;
  added: { id: string; text: string }[];
}
/** Sections on screen with added paragraphs: where the Explain buttons go. */
let slots: ExplainSlot[] = [];
/** Explanations on screen, by paragraph id. */
const shownExplanations = new Map<string, HTMLElement>();
let aiEnabled = true;
let currentView: AiView = 'switch-only';
let ownDownload = false;
let refreshSeq = 0;

function progressRow(fraction: number | null): { row: HTMLElement; set(f: number): void } {
  const row = el('div', undefined, 'ai-progress');
  const bar = el('progress');
  bar.max = 1;
  if (fraction !== null) bar.value = fraction;
  const text = el('p', aiDownloadingText(fraction), 'small');
  row.append(text, bar);
  return {
    row,
    set(f: number) {
      bar.value = f;
      text.textContent = aiDownloadingText(f);
    },
  };
}

function downloadOffer(): HTMLElement {
  const box = el('div', undefined, 'ai-offer');
  const button = el('button', AI_DOWNLOAD_BUTTON);
  button.type = 'button';
  button.addEventListener('click', () => void download());
  box.append(el('p', aiDownloadText()), button);
  return box;
}

/** Started only by a click on the download button; Chrome downloads the model, not Redline. */
async function download(): Promise<void> {
  if (!languageModel || ownDownload) return;
  ownDownload = true;
  const progress = progressRow(0);
  aiStatus.replaceChildren(progress.row);
  try {
    await startDownload(languageModel, (f) => progress.set(f));
  } catch {
    // What Chrome reports next decides what the panel shows.
  } finally {
    ownDownload = false;
  }
  await refreshAi();
}

function drawSlot(s: ExplainSlot): void {
  if (currentView !== 'explain-buttons') {
    s.slot.replaceChildren();
    return;
  }
  if (s.slot.firstChild) return;
  const button = el('button', explainButtonText(s.added.length), 'explain');
  button.type = 'button';
  button.addEventListener('click', () => void explain(s, button));
  s.slot.append(button);
}

function sourceLink(id: string): HTMLAnchorElement {
  const a = el('a', SOURCE_LINK_TEXT);
  a.href = `#${id}`;
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.focus({ preventScroll: true });
    target.classList.add('flash');
    setTimeout(() => target.classList.remove('flash'), 1500);
  });
  return a;
}

/** Shows one paragraph's outcome under it: the explanation with source links and label, or the fallback. */
function showExplanation(e: Explanation, para: { id: string; text: string }): void {
  const box = el('div', undefined, 'explanation');
  if (e.ok) {
    const text = el('p');
    e.sentences.forEach((s, i) => {
      if (i > 0) text.append(document.createTextNode(' '));
      text.append(document.createTextNode(`${s.text} (`), sourceLink(s.paragraphId), document.createTextNode(')'));
    });
    box.append(text, el('p', AI_LABEL, 'ai-label'));
  } else if (e.reason === 'too-long') {
    box.append(el('p', explainTooLongText(), 'ai-failed'));
  } else {
    box.append(el('p', explainFailedText(e.reason), 'ai-failed'));
    // Failed or rejected paragraphs are not sent again by Explain; this button sends this paragraph only.
    const again = el('button', TRY_AGAIN_TEXT, 'try-again');
    again.type = 'button';
    again.addEventListener('click', () => void retry(para, again));
    box.append(again);
  }
  shownExplanations.get(e.paragraphId)?.remove();
  shownExplanations.set(e.paragraphId, box);
  document.getElementById(e.paragraphId)?.append(box);
}

/** One console line per paragraph, as it finishes: where the time went, and why an answer was rejected. */
function logOutcome(where: string, e: Explanation, info: ExplainInfo): void {
  const outcome = e.ok
    ? e.fromCache ? 'saved explanation' : 'explained'
    : e.reason === 'rejected'
      ? `answer rejected (${info.why ?? 'reason not recorded'})${info.askedModel ? '' : ', earlier'}`
      : e.reason === 'failed' ? `failed${info.askedModel ? '' : ', earlier'}` : 'too long to send';
  console.info(`Redline explanation ${e.paragraphId} (${where}): ${outcome}, ${info.askedModel ? 'sent to the model' : 'model not asked'}, ${(info.ms / 1000).toFixed(1)} s`);
}

async function explain(s: ExplainSlot, button: HTMLButtonElement): Promise<void> {
  if (!languageModel) return;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = EXPLAINING_TEXT;
  const byId = new Map(s.added.map((p) => [p.id, p]));
  let asked = 0;
  const t0 = performance.now();
  try {
    const r = await explainSection(languageModel, s.added, {
      cache: store,
      show: (e, info) => {
        if (info.askedModel) asked += 1;
        logOutcome(sectionTitle(s.item), e, info);
        showExplanation(e, byId.get(e.paragraphId)!);
      },
    });
    console.info(`Redline explanations, ${sectionTitle(s.item)}: ${s.added.length} paragraphs, ${asked} sent to the model, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    // Status re-check 3 of 3: new paragraphs needed the model and it is gone (or not ready), so ask Chrome again.
    if (r === 'unavailable') await refreshAi();
  } catch {
    for (const p of s.added) if (!shownExplanations.has(p.id)) showExplanation({ paragraphId: p.id, ok: false, reason: 'failed' }, p);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

async function retry(para: { id: string; text: string }, button: HTMLButtonElement): Promise<void> {
  if (!languageModel) return;
  button.disabled = true;
  button.textContent = EXPLAINING_TEXT;
  const item = para.id.split('-')[1] as SectionItem;
  try {
    const r = await tryAgain(languageModel, para, {
      cache: store,
      show: (e, info) => {
        logOutcome(sectionTitle(item), e, info);
        showExplanation(e, para);
      },
    });
    if (r === 'unavailable') await refreshAi(); // status re-check 3 of 3
  } catch {
    showExplanation({ paragraphId: para.id, ok: false, reason: 'failed' }, para);
  } finally {
    // Still on screen (the model was gone): the button works again.
    if (button.isConnected) {
      button.disabled = false;
      button.textContent = TRY_AGAIN_TEXT;
    }
  }
}

function drawAi(state: AiState): void {
  currentView = aiView(state);
  aiSwitch.textContent = aiSwitchText(aiEnabled);
  aiSwitch.setAttribute('aria-pressed', String(aiEnabled));
  if (!ownDownload) {
    aiStatus.replaceChildren();
    if (currentView === 'notice') aiStatus.append(el('p', aiNoticeText(state === 'no-api' ? 'no-api' : 'unavailable'), 'note'));
    else if (currentView === 'download-button') aiStatus.append(downloadOffer());
    else if (currentView === 'downloading') aiStatus.append(progressRow(null).row);
  }
  if (currentView === 'switch-only') {
    for (const e of shownExplanations.values()) e.remove();
    shownExplanations.clear();
  }
  for (const s of slots) drawSlot(s);
}

/** Asks Chrome for the status now and redraws the AI parts of the panel. */
async function refreshAi(): Promise<void> {
  const seq = ++refreshSeq;
  aiEnabled = await getAiEnabled(store).catch(() => true);
  const state = await aiState(languageModel, aiEnabled);
  if (seq === refreshSeq) drawAi(state);
}

aiSwitch.addEventListener('click', async () => {
  aiEnabled = !aiEnabled;
  await setAiEnabled(store, aiEnabled).catch(() => {});
  await refreshAi();
});

// Status re-check 2 of 3: the panel becomes visible again.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void refreshAi();
});

let busyWith: string | null = null;

async function show(ticker: string): Promise<void> {
  const t = ticker.trim().toUpperCase();
  if (!t || busyWith === t) return;
  busyWith = t;
  input.value = t;
  go.disabled = true;
  timing.textContent = '';
  result.replaceChildren(el('p', `Looking up ${t} and downloading its two most recent yearly reports from SEC.gov…`, 'busy'));
  const t0 = performance.now();
  try {
    const res = await chrome.runtime.sendMessage<CompareRequest, CompareResponse>({ type: 'compare', ticker: t });
    render(res);
    if (res.ok && res.kind === 'comparison') {
      const seconds = (performance.now() - t0) / 1000;
      timing.textContent = `Compared in ${seconds.toFixed(1)} s${res.fromCache ? ' (saved comparison)' : ''}.`;
    }
  } catch {
    result.replaceChildren(el('p', "Redline's background service didn't answer. Close the side panel and try again.", 'message'));
  } finally {
    go.disabled = false;
    busyWith = null;
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  void show(input.value);
});

// The popup opens the panel with ?ticker=..., or messages an already open panel.
chrome.runtime.onMessage.addListener((msg: unknown, sender) => {
  const m = msg as PanelShowRequest;
  if (sender.id === chrome.runtime.id && m?.type === 'panel-show' && typeof m.ticker === 'string') void show(m.ticker);
  return false;
});

void refreshAi();

const initial = new URLSearchParams(location.search).get('ticker');
if (initial) void show(initial);
