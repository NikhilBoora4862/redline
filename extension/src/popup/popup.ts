/** Toolbar popup: type a ticker, see this year's and last year's 10-K (or why there isn't a pair). */
import { formatDate, displayName, messages } from '../shared/messages.ts';
import type { Filing, LookupRequest, LookupResponse, MatchResult, PanelShowRequest } from '../shared/types.ts';
import { filingDocumentUrl } from '../shared/urls.ts';

const form = document.getElementById('lookup-form') as HTMLFormElement;
const input = document.getElementById('ticker') as HTMLInputElement;
const go = document.getElementById('go') as HTMLButtonElement;
const result = document.getElementById('result') as HTMLElement;
const openPanel = document.getElementById('open-panel') as HTMLButtonElement;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

function reportCard(label: string, cik: number, f: Filing): HTMLElement {
  const card = el('div', undefined, 'report');
  card.append(el('div', label, 'label'));
  card.append(el('div', `Yearly report (10-K) for the year ending ${formatDate(f.reportDate)}`));
  const line = el('div', `Filed ${formatDate(f.filingDate)} · `);
  const a = el('a', 'Open on SEC.gov');
  a.href = filingDocumentUrl(cik, f);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  line.append(a);
  card.append(line);
  return card;
}

function render(r: MatchResult, stale: boolean): void {
  result.replaceChildren();
  if (r.company) result.append(el('h2', `${displayName(r.company.name)} (${r.ticker})`));
  if (r.kind === 'pair') {
    result.append(reportCard('This year', r.company.cik, r.current));
    result.append(reportCard('Last year', r.company.cik, r.prior));
    for (const n of r.notes) result.append(el('p', n.text, 'note'));
    const compare = el('button', 'Compare in side panel', 'primary');
    compare.type = 'button';
    compare.addEventListener('click', () => openPanelFor(r.ticker));
    result.append(compare);
  } else {
    result.append(el('p', r.message, 'message'));
  }
  if (stale) result.append(el('p', messages.staleNote(), 'note'));
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const ticker = input.value.trim();
  if (!ticker) return;
  go.disabled = true;
  result.replaceChildren(el('p', `Looking up ${ticker.toUpperCase()} on SEC.gov…`, 'busy'));
  try {
    const res = await chrome.runtime.sendMessage<LookupRequest, LookupResponse>({ type: 'lookup', ticker });
    if (res.ok) render(res.result, res.stale);
    else result.replaceChildren(el('p', res.message, 'message'));
  } catch {
    result.replaceChildren(el('p', "Redline's background service didn't answer. Close this window and try again.", 'message'));
  } finally {
    go.disabled = false;
  }
});

// sidePanel.open must run directly inside the click, so look up the window id ahead of time.
let windowId: number | undefined;
void chrome.windows.getCurrent().then((w) => { windowId = w.id; });
openPanel.addEventListener('click', () => {
  if (windowId !== undefined) void chrome.sidePanel.open({ windowId }).then(() => window.close());
});

/** Open the side panel on this ticker's comparison. No storage permission: the ticker travels in the panel's URL. */
function openPanelFor(ticker: string): void {
  if (windowId === undefined) return;
  void chrome.sidePanel.setOptions({ path: `sidepanel/sidepanel.html?ticker=${encodeURIComponent(ticker)}` });
  void chrome.sidePanel
    .open({ windowId })
    .then(() => chrome.runtime.sendMessage<PanelShowRequest>({ type: 'panel-show', ticker }).catch(() => undefined))
    .then(() => window.close());
}
