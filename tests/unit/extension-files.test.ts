import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SEC_USER_AGENT } from '../../extension/src/shared/config.ts';

const EXT = join(import.meta.dirname, '..', '..', 'extension');
const manifest = JSON.parse(readFileSync(join(EXT, 'manifest.json'), 'utf8'));
const rules = JSON.parse(readFileSync(join(EXT, 'rules', 'sec_user_agent.json'), 'utf8'));

describe('manifest', () => {
  test('is Manifest V3 with a module service worker', () => {
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.background.type, 'module');
  });

  test('asks only for the approved permissions', () => {
    assert.deepEqual([...manifest.permissions].sort(), ['declarativeNetRequestWithHostAccess', 'sidePanel']);
    assert.deepEqual([...manifest.host_permissions].sort(), ['https://data.sec.gov/*', 'https://www.sec.gov/*']);
    assert.equal(manifest.optional_permissions, undefined);
    assert.equal(manifest.optional_host_permissions, undefined);
    assert.equal(manifest.content_scripts, undefined);
  });

  test('registers the header rule file', () => {
    const r = manifest.declarative_net_request.rule_resources;
    assert.equal(r.length, 1);
    assert.equal(r[0].path, 'rules/sec_user_agent.json');
    assert.equal(r[0].enabled, true);
  });
});

describe('User-Agent header rule', () => {
  test('the project User-Agent uses the project email', () => {
    assert.equal(SEC_USER_AGENT, 'Redline research redlineproject68@gmail.com');
  });

  test('sets exactly the configured User-Agent', () => {
    assert.equal(rules.length, 1);
    const rule = rules[0];
    assert.equal(rule.action.type, 'modifyHeaders');
    assert.deepEqual(rule.action.requestHeaders, [{ header: 'User-Agent', operation: 'set', value: SEC_USER_AGENT }]);
  });

  test("applies only to Redline's own data requests to the two SEC hosts", () => {
    const c = rules[0].condition;
    assert.deepEqual([...c.requestDomains].sort(), ['data.sec.gov', 'www.sec.gov']);
    assert.deepEqual(c.resourceTypes, ['xmlhttprequest']);
    assert.deepEqual(c.excludedInitiatorDomains, ['sec.gov']);
  });
});

describe('network rule: source code only names allowed hosts', () => {
  const ALLOWED = new Set(['www.sec.gov', 'data.sec.gov']);
  function* files(dir: string): Generator<string> {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) yield* files(p);
      else if (/\.(ts|html|json|css)$/.test(name)) yield p;
    }
  }
  test('every http(s) URL in extension/src and extension/rules is on an allowed host', () => {
    for (const file of [...files(join(EXT, 'src')), ...files(join(EXT, 'rules'))]) {
      for (const m of readFileSync(file, 'utf8').matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
        assert.ok(ALLOWED.has(m[1]!.toLowerCase()), `${file} mentions ${m[0]}`);
      }
    }
  });
});
