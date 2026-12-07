/** decodeFiling: bytes to text the way a browser would show the filing. Order: declared charset, then UTF-8, then windows-1252. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, until, type DecodeModule } from '../support/engine.ts';

const opts = until('decode');
const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...new TextEncoder().encode(p)] : p)));

describe('decodeFiling', () => {
  test('reads UTF-8 when nothing is declared', opts, async () => {
    const { decodeFiling } = await loadEngine<DecodeModule>('decode');
    assert.equal(decodeFiling(bytes('<p>Risk – Factors’</p>')), '<p>Risk – Factors’</p>');
  });

  test('falls back to windows-1252 when the bytes are not valid UTF-8', opts, async () => {
    const { decodeFiling } = await loadEngine<DecodeModule>('decode');
    assert.equal(decodeFiling(bytes('<p>Company', [0x92], 's ', [0x93], 'risk', [0x94], '</p>')), '<p>Company’s “risk”</p>');
  });

  test('uses a charset declared in the page', opts, async () => {
    const { decodeFiling } = await loadEngine<DecodeModule>('decode');
    assert.equal(decodeFiling(bytes('<meta charset="windows-1252"><p>a', [0x96], 'b</p>')), '<meta charset="windows-1252"><p>a–b</p>');
    assert.equal(
      decodeFiling(bytes('<meta http-equiv="Content-Type" content="text/html; charset=utf-8"><p>é</p>')),
      '<meta http-equiv="Content-Type" content="text/html; charset=utf-8"><p>é</p>',
    );
  });

  test('a charset in the Content-Type header wins over the page', opts, async () => {
    const { decodeFiling } = await loadEngine<DecodeModule>('decode');
    assert.equal(decodeFiling(bytes('<meta charset="utf-8"><p>', [0x93], 'x', [0x94], '</p>'), 'text/html; charset=windows-1252'), '<meta charset="utf-8"><p>“x”</p>');
  });

  test('a page that declares UTF-8 but is not valid UTF-8 still decodes (as windows-1252)', opts, async () => {
    const { decodeFiling } = await loadEngine<DecodeModule>('decode');
    assert.equal(decodeFiling(bytes('<meta charset="utf-8"><p>', [0x92], '</p>')), '<meta charset="utf-8"><p>’</p>');
  });
});
