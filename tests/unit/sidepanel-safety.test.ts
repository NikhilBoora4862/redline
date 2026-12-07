/**
 * Filing text is untrusted: it comes from documents written by others. The side panel and popup must only ever
 * set it as plain text (textContent, createTextNode), never parse it as HTML.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..', '..', 'extension', 'src');
const HTML_SINKS = /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|DOMParser)\b/;

test('side panel and popup code never turns text into HTML', () => {
  const offenders: string[] = [];
  for (const dir of ['sidepanel', 'popup']) {
    for (const f of readdirSync(join(SRC, dir))) {
      if (!f.endsWith('.ts')) continue;
      readFileSync(join(SRC, dir, f), 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (HTML_SINKS.test(line)) offenders.push(`${dir}/${f}:${i + 1}: ${line.trim()}`);
        });
    }
  }
  assert.deepEqual(offenders, []);
});
