/**
 * The built extension (scripts/build.mjs) loads in Chrome as-is: every import is a relative path to a file
 * that is in the build, third-party code ships with its license, and vendored code uses no Node or DOM APIs
 * (the service worker has neither).
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..', '..');
let dist = '';

function jsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? jsFiles(p) : n.endsWith('.js') ? [p] : [];
  });
}

// import x from "a"; export { y } from "a"; import "a"; import("a")
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"']+)\1/g;

before(() => {
  dist = join(mkdtempSync(join(tmpdir(), 'redline-build-')), 'dist');
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'build.mjs')], { env: { ...process.env, REDLINE_DIST: dist }, stdio: 'pipe' });
});
after(() => rmSync(dirname(dist), { recursive: true, force: true }));

describe('built extension', () => {
  test('every import is a relative path to a file inside the build', () => {
    const problems: string[] = [];
    for (const f of jsFiles(dist)) {
      for (const [, , spec] of readFileSync(f, 'utf8').matchAll(SPECIFIER)) {
        const where = `${relative(dist, f)}: "${spec}"`;
        if (!spec!.startsWith('./') && !spec!.startsWith('../')) problems.push(`${where} is a package name, which Chrome cannot load`);
        else {
          const target = resolve(dirname(f), spec!);
          if (!target.startsWith(dist + sep)) problems.push(`${where} points outside the build`);
          else if (!existsSync(target)) problems.push(`${where} does not exist`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  test('ships exactly the approved third-party packages, each with its license file', () => {
    const vendor = join(dist, 'vendor');
    assert.deepEqual(readdirSync(vendor).sort(), ['entities', 'htmlparser2']);
    assert.match(readFileSync(join(vendor, 'htmlparser2', 'LICENSE'), 'utf8'), /Permission is hereby granted/); // MIT
    assert.match(readFileSync(join(vendor, 'entities', 'LICENSE'), 'utf8'), /Redistribution and use in source and binary forms/); // BSD-2-Clause
  });

  test('vendored code uses no Node or DOM APIs and makes no network requests', () => {
    const banned = /["']node:|\brequire\(|\bprocess\.|\bBuffer\.|\bDOMParser\b|\bdocument\.|\bwindow\.|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|importScripts/;
    const hits = jsFiles(join(dist, 'vendor')).filter((f) => banned.test(readFileSync(f, 'utf8'))).map((f) => relative(dist, f));
    assert.deepEqual(hits, []);
  });

  test('the vendored parser loads from the build and reports tags and decoded text', async () => {
    const { Parser } = (await import(pathToFileURL(join(dist, 'vendor', 'htmlparser2', 'dist', 'Parser.js')).href)) as typeof import('htmlparser2');
    const events: string[] = [];
    const p = new Parser({
      onopentagname: (n) => events.push(`<${n}>`),
      ontext: (t) => events.push(t),
      onclosetag: (n) => events.push(`</${n}>`),
    });
    p.write('<P>Risk&nbsp;Factors &amp; <ix:header>x</ix:header><span>CY</span><span>BER</P>');
    p.end();
    assert.equal(events.join(''), '<p>Risk\u00a0Factors & <ix:header>x</ix:header><span>CY</span><span>BER</span></p>');
  });

  test('topic keyword lists are built into engine/topics.js: no JSON module to load in the service worker', async () => {
    const code = readFileSync(join(dist, 'engine', 'topics.js'), 'utf8');
    assert.doesNotMatch(code, /\.json['"]/, 'no import of a .json file');
    assert.doesNotMatch(code, /^\s*import[\s{*'"]|\bimport\s*\(/m, 'topics.js has no import statement or import()');
    assert.equal(existsSync(join(dist, 'engine', 'topics.json')), false, 'topics.json itself is not shipped');
    const built = (await import(pathToFileURL(join(dist, 'engine', 'topics.js')).href)) as { TOPICS: unknown };
    const frozen = JSON.parse(readFileSync(join(ROOT, 'extension', 'src', 'engine', 'topics.json'), 'utf8')) as { topics: unknown };
    assert.deepEqual(built.TOPICS, frozen.topics);
  });
});
