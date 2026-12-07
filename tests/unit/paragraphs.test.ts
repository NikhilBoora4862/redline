/**
 * buildParagraphs: PLAN.md "Paragraph". The item heading line is not a paragraph (text sharing its line is kept);
 * page numbers, page footers, "Table of Contents" lines, separators and running headers inside the section are
 * removed first; then each line under 40 characters is merged into the next line, and a short line with no next
 * line stays as its own paragraph. Paragraph text joins its lines with '\n'; tokens are normalizeTokens(text).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, until, type NormalizeModule, type ParagraphsModule } from '../support/engine.ts';

const opts = until('paragraphs', 'normalize', 'section-end', 'classify');

const LONG_A = 'The Company depends on outsourcing partners located primarily in Asia for manufacturing.';
const LONG_B = 'The Company faces substantial competition in every market where it sells its products.';
const LONG_C = 'Cybersecurity incidents could disrupt operations and expose confidential customer data.';

async function texts(lines: string[], counts: Record<string, number> = {}): Promise<string[]> {
  const { buildParagraphs } = await loadEngine<ParagraphsModule>('paragraphs');
  return buildParagraphs(lines, new Map(Object.entries(counts))).map((p) => p.text);
}

describe('buildParagraphs', () => {
  test('the heading line is not a paragraph', opts, async () => {
    assert.deepEqual(await texts(['Item 1A. Risk Factors', LONG_A, LONG_B]), [LONG_A, LONG_B]);
  });

  test('text that shares the heading line is kept', opts, async () => {
    assert.deepEqual(await texts([`Item 1A. Risk Factors. ${LONG_A}`, LONG_B]), [LONG_A, LONG_B]);
  });

  test('short headings merge into the next paragraph', opts, async () => {
    assert.deepEqual(await texts(['Item 3. Legal Proceedings', 'Epic Games', LONG_A, 'Masimo', LONG_B]), [
      `Epic Games\n${LONG_A}`,
      `Masimo\n${LONG_B}`,
    ]);
  });

  test('several short lines in a row all merge into the next long line', opts, async () => {
    assert.deepEqual(await texts(['Item 1A. Risk Factors', 'Business Risks', 'Supply Chain', LONG_A]), [`Business Risks\nSupply Chain\n${LONG_A}`]);
  });

  test('a line of exactly 40 characters is a paragraph of its own', opts, async () => {
    const exactly40 = 'Our stock price may be volatile at times';
    assert.equal([...exactly40].length, 40);
    assert.deepEqual(await texts(['Item 1A. Risk Factors', exactly40, LONG_A]), [exactly40, LONG_A]);
  });

  test('a short last line with no next line stays a paragraph', opts, async () => {
    assert.deepEqual(await texts(['Item 3. Legal Proceedings', LONG_A, 'None.']), [LONG_A, 'None.']);
  });

  test('page numbers inside a section are removed (Tesla 1C has "27")', opts, async () => {
    assert.deepEqual(await texts(['Item 1C. Cybersecurity', LONG_A, '27', LONG_C]), [LONG_A, LONG_C]);
  });

  test('page footers are removed (Apple: "Apple Inc. | 2024 Form 10-K | 5")', opts, async () => {
    assert.deepEqual(await texts(['Item 1A. Risk Factors', LONG_A, 'Apple Inc. | 2024 Form 10-K | 5', LONG_B]), [LONG_A, LONG_B]);
    assert.deepEqual(await texts(['Item 1A. Risk Factors', LONG_A, '2024 FORM 10-K 33', LONG_B]), [LONG_A, LONG_B]);
  });

  test('"Table of Contents" lines and separators are removed', opts, async () => {
    assert.deepEqual(await texts(['Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations', LONG_A, 'Table of Contents', '__________', LONG_B]), [LONG_A, LONG_B]);
  });

  test('a page break line does not merge into the next paragraph even though it is short', opts, async () => {
    assert.deepEqual(await texts(['Item 1C. Cybersecurity', LONG_A, '28', 'Governance', LONG_C]), [LONG_A, `Governance\n${LONG_C}`]);
  });

  test('running headers (short lines repeated 10 or more times in the filing) are removed', opts, async () => {
    const lines = ['Item 1A. Risk Factors', LONG_A, 'Alphabet Inc.', LONG_B];
    assert.deepEqual(await texts(lines, { 'Alphabet Inc.': 40 }), [LONG_A, LONG_B]);
    assert.deepEqual(await texts(lines, { 'Alphabet Inc.': 1 }), [LONG_A, `Alphabet Inc.\n${LONG_B}`]);
  });

  test('a section with only its heading has no paragraphs', opts, async () => {
    assert.deepEqual(await texts(['Item 1C. Cybersecurity']), []);
  });

  test('tokens are the normalized text', opts, async () => {
    const { buildParagraphs } = await loadEngine<ParagraphsModule>('paragraphs');
    const { normalizeTokens } = await loadEngine<NormalizeModule>('normalize');
    const paras = buildParagraphs(['Item 3. Legal Proceedings', 'Epic Games', LONG_A], new Map());
    assert.equal(paras.length, 1);
    assert.deepEqual(paras[0]!.tokens, normalizeTokens(`Epic Games\n${LONG_A}`));
  });
});
