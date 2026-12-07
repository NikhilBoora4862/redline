/**
 * extractLines: filing HTML to lines of text, with the same rules as scripts/draft_boundaries.py
 * (the reviewed boundaries use its line numbers). Every expected value below is what the Python extractor returns.
 * Block tags end a line; table cells add a space; inline tags add nothing; script, style, head, title, noscript,
 * ix:header and display:none parts are skipped; entities are decoded; runs of whitespace become one space.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, until, type TextLinesModule } from '../support/engine.ts';

const opts = until('text-lines');
const cases: [string, string, string[]][] = [
  ['block tags end a line', '<p>Item 1A.</p><p>Risk Factors</p>', ['Item 1A.', 'Risk Factors']],
  ['inline tags add no space (a word split across spans stays whole)', '<p><span>CY</span><span>BERSECURITY</span></p>', ['CYBERSECURITY']],
  ['table cells add a space, rows end a line', '<table><tr><td>Total</td><td>$5</td></tr><tr><td>Net</td><td>(3)</td></tr></table>', ['Total $5', 'Net (3)']],
  ['line breaks end a line', 'first<br>second<br/>third', ['first', 'second', 'third']],
  ['tag names are not case sensitive', '<P>Upper <B>case</B> tags</P><DIV>next</DIV>', ['Upper case tags', 'next']],
  [
    'head, title, style, script and noscript are skipped',
    '<html><head><title>10-K</title><style>p{}</style></head><body><script>var x=1;</script><noscript>no</noscript><p>kept</p></body></html>',
    ['kept'],
  ],
  ['the inline XBRL header is skipped', '<ix:header><ix:references>refs</ix:references></ix:header><p>after header</p>', ['after header']],
  ['display:none hides an element and everything inside it', '<div style="display:none"><ix:header><ix:hidden>x</ix:hidden></ix:header></div><p>visible</p>', ['visible']],
  ['display:none with nested tags of the same name', '<div style="DISPLAY: none">hidden<div>nested hidden</div>still hidden</div><p>shown</p>', ['shown']],
  ['display:none on an inline element', '<p>outer<span style="display:none">gone</span>inner</p>', ['outerinner']],
  ['display:none on a void tag hides nothing after it', '<p>a<img style="display:none" src="x.png">b</p>', ['ab']],
  ['entities are decoded', '<p>Risk&nbsp;Factors &amp; &#8220;quotes&#8221; &rsquo; &#x2014;</p>', ['Risk Factors & “quotes” ’ —']],
  [
    'whitespace, zero-width and ideographic spaces collapse; empty lines are dropped',
    '<p>  many \t\n  spaces\u200band\u3000ideographic\ufeffend  </p><p>   </p><p>\u00a0</p>',
    ['many spaces and ideographic end'],
  ],
  ['inline XBRL facts are inline', '<p>Revenue was <ix:nonFraction name="us-gaap:Revenues">5</ix:nonFraction> million</p>', ['Revenue was 5 million']],
  ['comments are ignored', '<p>before<!-- a comment -->after</p>', ['beforeafter']],
  ['cells outside a row still add spaces', '<td>cell one</td><td>cell two</td>', ['cell one cell two']],
  ['list items are lines', '<li>one</li><li>two</li>', ['one', 'two']],
  ['a heading styled with a span stays on one line', '<p>Item 7.<span style="font-weight:bold">Management’s Discussion</span></p>', ['Item 7.Management’s Discussion']],  // Tags written ending in "/>" are complete in themselves (Python's rule): block tags end the line, nothing else happens.
  [
    'self-closing br, div and td: block tags end the line; no hiding, no skipping, no cell space',
    '<p>a<br/>b</p><div/>c<div>d<div/>e</div><table><tr><td>x</td><td/><td style="display:none"/><td>y</td></tr></table><div style="display:none"/><p>after</p>',
    ['a', 'b', 'c', 'd', 'e', 'x y', 'after'],
  ],
  ['self-closing script and style hide nothing after them', '<p>before</p><script/><p>middle</p><style type="text/css"/><p>after</p>', ['before', 'middle', 'after']],
];

describe('extractLines', () => {
  for (const [name, html, want] of cases) {
    test(name, opts, async () => {
      const { extractLines } = await loadEngine<TextLinesModule>('text-lines');
      assert.deepEqual(extractLines(html), want);
    });
  }
});
