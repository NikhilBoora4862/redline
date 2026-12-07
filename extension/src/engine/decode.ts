/**
 * Filing bytes to text. Order (same as scripts/draft_boundaries.py): the charset in the Content-Type header,
 * else one declared in the first 4 KB of the page, then UTF-8, then windows-1252.
 * Labels are read the way browsers read them (WHATWG Encoding), so "iso-8859-1" means windows-1252.
 */

const DECLARED_CHARSET = /charset=["']?([a-z0-9_-]+)/;
const FALLBACKS = ['utf-8', 'windows-1252'];

function charsetOf(text: string | null | undefined): string | null {
  return text ? (DECLARED_CHARSET.exec(text.toLowerCase())?.[1] ?? null) : null;
}

function tryDecode(bytes: Uint8Array, label: string): string | null {
  try {
    // ignoreBOM: keep a byte-order mark as text, like Python; it is whitespace to the line extractor.
    return new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null; // unknown label, or bytes that are not valid in this encoding
  }
}

export function decodeFiling(bytes: Uint8Array, contentType?: string | null): string {
  let head = '';
  for (const b of bytes.subarray(0, 4096)) if (b < 0x80) head += String.fromCharCode(b); // ASCII only, like Python's decode("ascii", "ignore")
  const declared = charsetOf(contentType) ?? charsetOf(head);
  for (const label of declared ? [declared, ...FALLBACKS] : FALLBACKS) {
    const text = tryDecode(bytes, label);
    if (text !== null) return text;
  }
  return new TextDecoder('windows-1252').decode(bytes); // not reached: windows-1252 maps every byte
}
