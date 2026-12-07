/**
 * Word-level diff inside a pair of paragraphs (PLAN.md "Reworded"). Words are compared exactly; the whitespace
 * after each word travels with it, so the parts rebuild both texts exactly. Uses Myers' algorithm, which keeps the
 * most words in common and is fast when the two texts are close. Within each changed stretch, deleted text comes
 * before inserted text, and adjacent parts of the same kind are merged.
 */

export interface WordDiffPart {
  op: 'equal' | 'delete' | 'insert';
  text: string;
}

interface Split {
  lead: string;
  words: string[];
  gaps: string[]; // whitespace after each word
}

function split(text: string): Split {
  const lead = /^\s*/u.exec(text)![0];
  const words: string[] = [];
  const gaps: string[] = [];
  for (const m of text.slice(lead.length).matchAll(/(\S+)(\s*)/gu)) {
    words.push(m[1]!);
    gaps.push(m[2]!);
  }
  return { lead, words, gaps };
}

type Step = 'equal' | 'delete' | 'insert';

/** Myers' O(ND) shortest edit script, as a list of steps over a and b in order. */
function editScript(a: readonly string[], b: readonly string[]): Step[] {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2)); // v[k] for k in [-d-1, d+1], before step d
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1]! < v[off + k + 1]!) ? v[off + k + 1]! : v[off + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
  }
  const steps: Step[] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const prev = trace[d]!;
    const at = (k: number) => prev[k + d + 1]!;
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      steps.push('equal');
      x--;
      y--;
    }
    steps.push(prevK === k + 1 ? 'insert' : 'delete');
    x = prevX;
    y = prevY;
  }
  while (x > 0 && y > 0) {
    steps.push('equal');
    x--;
    y--;
  }
  return steps.reverse();
}

export function wordDiff(oldText: string, newText: string): WordDiffPart[] {
  const a = split(oldText);
  const b = split(newText);
  const parts: WordDiffPart[] = [];
  let del = '';
  let ins = '';
  const push = (op: WordDiffPart['op'], text: string) => {
    if (!text) return;
    const last = parts[parts.length - 1];
    if (last && last.op === op) last.text += text;
    else parts.push({ op, text });
  };
  const flush = () => {
    push('delete', del);
    push('insert', ins);
    del = '';
    ins = '';
  };
  const equal = (text: string) => {
    flush();
    push('equal', text);
  };

  if (a.lead === b.lead) equal(a.lead);
  else {
    del += a.lead;
    ins += b.lead;
  }
  let i = 0;
  let j = 0;
  for (const step of editScript(a.words, b.words)) {
    if (step === 'equal') {
      equal(a.words[i]!);
      if (a.gaps[i] === b.gaps[j]) equal(a.gaps[i]!);
      else {
        del += a.gaps[i];
        ins += b.gaps[j];
      }
      i++;
      j++;
    } else if (step === 'delete') {
      del += a.words[i]! + a.gaps[i]!;
      i++;
    } else {
      ins += b.words[j]! + b.gaps[j]!;
      j++;
    }
  }
  flush();
  return parts;
}
