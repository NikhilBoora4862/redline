/**
 * Engine tests are written before the engine (CLAUDE.md). Each test file loads its engine module through
 * loadEngine(), and passes until(name) as its test options:
 *   - while extension/src/engine/<name>.ts does not exist, the tests are reported as TODO;
 *   - as soon as the file exists, they run as normal tests and must pass.
 * The interfaces below are the approved engine API (Phase 2 plan, 2026-12-07).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ENGINE_DIR = join(import.meta.dirname, '..', '..', 'extension', 'src', 'engine');

export type EngineName = 'decode' | 'text-lines' | 'headings' | 'section-end' | 'classify' | 'layout' | 'sections';

export function engineExists(name: EngineName): boolean {
  return existsSync(join(ENGINE_DIR, `${name}.ts`));
}

export function until(...names: EngineName[]): { todo?: string } {
  const missing = names.filter((n) => !engineExists(n));
  return missing.length ? { todo: `not written yet: ${missing.map((n) => `extension/src/engine/${n}.ts`).join(', ')}` } : {};
}

export async function loadEngine<T>(name: EngineName): Promise<T> {
  return (await import(pathToFileURL(join(ENGINE_DIR, `${name}.ts`)).href)) as T;
}

export type ItemId = '1A' | '1C' | '3' | '7';
export const ITEMS: readonly ItemId[] = ['1A', '1C', '3', '7'];

export interface DecodeModule {
  decodeFiling(bytes: Uint8Array, contentType?: string | null): string;
}
export interface TextLinesModule {
  extractLines(html: string): string[];
}
export interface HeadingsModule {
  headingItem(line: string): string | null;
  isTocEntry(lines: readonly string[], i: number, item: string): boolean;
}
export interface SectionEndModule {
  trimSectionEnd(lines: readonly string[], start: number, end: number, lineCounts: ReadonlyMap<string, number>): number;
  countLines(lines: readonly string[]): Map<string, number>;
}
export interface ClassifyModule {
  sectionBody(lines: readonly string[], start: number, end: number): string;
  classifySection(item: ItemId, body: string): 'present' | 'not-required' | 'pointer';
}
export interface LayoutModule {
  isCrossReferenceLayout(lines: readonly string[]): boolean;
}

export interface FoundSection {
  item: ItemId;
  status: 'present' | 'not-required' | 'pointer';
  startLine: number;
  endLine: number;
  text: string;
}
export interface AbsentSection {
  item: ItemId;
  status: 'absent';
  requiredButMissing: boolean;
}
export type SectionResults =
  | { flagged: false; sections: Record<ItemId, FoundSection | AbsentSection> }
  | { flagged: true; reason: 'cross-reference-layout' };
export interface SectionsModule {
  findSections(lines: readonly string[], reportDate: string): SectionResults;
}
