/**
 * Filing HTML to lines of text. Same rules as scripts/draft_boundaries.py, whose line numbers the reviewed
 * section boundaries use:
 *   - block tags (p, div, br, tr, li, headings, table ...) end a line;
 *   - table cells (td, th) add a space;
 *   - inline tags add nothing, so a word split across spans stays whole;
 *   - script, style, head, title, noscript, the inline XBRL header and anything styled display:none are skipped;
 *   - entities are decoded and runs of whitespace become one space; empty lines are dropped.
 *
 * Runs in Node and in the extension's service worker: htmlparser2's streaming Parser, no DOM.
 * The Parser repairs HTML (implied and void-element closes); those repair events are ignored so that
 * only tags written in the filing count, as in Python's tokenizer.
 * A tag written ending in "/>" (XHTML style, e.g. <td style="display:none"/>) is complete in itself, as in
 * Python: a block tag ends the line and nothing else happens (no hiding, no skipping, no cell space).
 */
import { Parser } from 'htmlparser2';

const BLOCK = new Set([
  'p', 'div', 'br', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'ul', 'ol', 'hr',
  'section', 'article', 'blockquote', 'pre', 'center', 'dt', 'dd', 'dl', 'thead', 'tbody', 'tfoot',
  'caption', 'body', 'html', 'form', 'header', 'footer', 'nav', 'address', 'figure', 'page',
]);
const CELL = new Set(['td', 'th']);
const SKIP = new Set(['script', 'style', 'head', 'title', 'ix:header', 'noscript']);
const SLASH = 0x2f;
const VOID = new Set(['br', 'hr', 'img', 'meta', 'link', 'input', 'col', 'area', 'base', 'wbr', 'source']);

// Python's \s (Unicode whitespace) plus the extra spaces in draft_boundaries.py's SPACES pattern.
const SPACES = /[\t\n\v\f\r \x1c-\x1f\x85\xa0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff]+/g;

export function extractLines(html: string): string[] {
  const lines: string[] = [];
  let buf = '';
  let skipTag: string | null = null;
  let skipDepth = 0;

  const flush = () => {
    let line = buf.replace(SPACES, ' ');
    if (line.startsWith(' ')) line = line.slice(1);
    if (line.endsWith(' ')) line = line.slice(0, -1);
    if (line) lines.push(line);
    buf = '';
  };

  const parser = new Parser(
    {
      onopentag(name, attribs, isImplied) {
        if (isImplied) return; // an opening tag the parser invented, not one in the filing
        if (html.charCodeAt(parser.endIndex - 1) === SLASH) {
          // written as <tag ... />: the character before the closing ">" is "/"
          if (skipTag === null && BLOCK.has(name)) flush();
          return;
        }
        if (skipTag !== null) {
          if (name === skipTag && !VOID.has(name)) skipDepth += 1;
          return;
        }
        const style = (attribs['style'] ?? '').replaceAll(' ', '').toLowerCase();
        if (SKIP.has(name) || (style.includes('display:none') && !VOID.has(name))) {
          skipTag = name;
          skipDepth = 1;
          return;
        }
        if (BLOCK.has(name)) flush();
        else if (CELL.has(name)) buf += ' ';
      },
      onclosetag(name, isImplied) {
        if (isImplied) return; // a close the parser added (void element, unclosed tag, end of file)
        if (skipTag !== null) {
          if (name === skipTag) {
            skipDepth -= 1;
            if (skipDepth === 0) skipTag = null;
          }
          return;
        }
        if (BLOCK.has(name)) flush();
        else if (CELL.has(name)) buf += ' ';
      },
      ontext(text) {
        if (skipTag === null) buf += text;
      },
    },
    // recognizeSelfClosing: "<script/>" and "<style/>" are complete tags, as in Python, instead of starting
    // a script or style block that would swallow the rest of the filing.
    { decodeEntities: true, recognizeSelfClosing: true },
  );
  parser.write(html);
  parser.end();
  flush();
  return lines;
}
