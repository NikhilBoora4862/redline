/**
 * Side panel: compare a company's latest 10-K with last year's, section by section.
 * Filing text is untrusted and is only ever set as plain text (textContent, text nodes), never as HTML.
 */
import type { DisplayParagraph, SectionComparison } from '../engine/compare.ts';
import { displayName, messages } from '../shared/messages.ts';
import type { CompareRequest, CompareResponse, Filing, PanelShowRequest } from '../shared/types.ts';
import { filingDocumentUrl } from '../shared/urls.ts';
import {
  NOT_ADVICE,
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

function paragraph(p: DisplayParagraph): HTMLElement {
  const box = el('div', undefined, `para ${p.kind}`);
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
  return box;
}

function sectionCard(s: SectionComparison, company: string, currentReportDate: string): HTMLElement {
  const card = el('section', undefined, 'card');
  card.append(el('h2', sectionTitle(s.item)));
  if (s.state !== 'compared') {
    card.append(el('p', sectionStateText(s.state, { company, item: s.item, currentReportDate, pointerText: s.pointerText })));
    for (const p of s.paragraphs) card.append(paragraph(p));
    return card;
  }
  card.append(el('p', scoreText(s.score!, s.similarity!), 'score'));
  card.append(el('p', countsText(s.counts!), 'counts'));

  const list = el('div');
  const folded = s.paragraphs.filter(foldedUnderUnchanged).length;
  let showAll = false;
  const draw = () => {
    // Folded paragraphs are only drawn when asked for, which keeps long sections fast.
    list.replaceChildren(...s.paragraphs.filter((p) => showAll || !foldedUnderUnchanged(p)).map(paragraph));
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
}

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

const initial = new URLSearchParams(location.search).get('ticker');
if (initial) void show(initial);
