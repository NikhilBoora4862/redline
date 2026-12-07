import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { IndexedDbCache, MemoryCache, type Cache } from '../../extension/src/background/cache.ts';

function suite(name: string, make: () => { a: Cache; reopen: () => Cache }) {
  describe(name, () => {
    test('miss returns undefined', async () => {
      assert.equal(await make().a.get('https://data.sec.gov/x'), undefined);
    });

    test('put then get returns the entry', async () => {
      const { a } = make();
      await a.put({ key: 'k', body: '{"x":1}', fetchedAt: 123 });
      assert.deepEqual(await a.get('k'), { key: 'k', body: '{"x":1}', fetchedAt: 123 });
    });

    test('put overwrites', async () => {
      const { a } = make();
      await a.put({ key: 'k', body: 'old', fetchedAt: 1 });
      await a.put({ key: 'k', body: 'new', fetchedAt: 2 });
      assert.equal((await a.get('k'))?.body, 'new');
    });

    test('large bodies round-trip', async () => {
      const { a } = make();
      const big = 'x'.repeat(5_000_000);
      await a.put({ key: 'big', body: big, fetchedAt: 1 });
      assert.equal((await a.get('big'))?.body.length, big.length);
    });

    test('entries survive reopening', async () => {
      const { a, reopen } = make();
      await a.put({ key: 'k', body: 'kept', fetchedAt: 1 });
      assert.equal((await reopen().get('k'))?.body, 'kept');
    });
  });
}

suite('IndexedDbCache', () => {
  const factory = new IDBFactory();
  return { a: new IndexedDbCache(factory), reopen: () => new IndexedDbCache(factory) };
});

suite('MemoryCache', () => {
  const a = new MemoryCache();
  return { a, reopen: () => a };
});
