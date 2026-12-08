import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RateLimiter, realClock, type Clock } from '../../extension/src/background/rate-limiter.ts';
import { SEC_MIN_INTERVAL_MS, SEC_REQUEST_SPACING_MS, SEC_SPACING_MARGIN_MS } from '../../extension/src/shared/config.ts';

/** A clock whose sleep advances time instantly, so tests run fast and exactly. */
class FakeClock implements Clock {
  t = 1_000_000;
  now(): number {
    return this.t;
  }
  async sleep(ms: number): Promise<void> {
    this.t += ms;
  }
}

/** A clock whose sleep wakes up 1.5 ms early, as real timers sometimes do (a sleep of 1.5 ms or less wakes on time). */
class EarlyWakeClock extends FakeClock {
  override async sleep(ms: number): Promise<void> {
    this.t += ms > 1.5 ? ms - 1.5 : ms;
  }
}

describe('rate limiter (2 requests per second)', () => {
  test('starts are at least 500 ms apart and in first-in, first-out order', async () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(500, clock);
    const starts: { i: number; t: number }[] = [];
    await Promise.all(
      Array.from({ length: 10 }, (_, i) => limiter.run(async () => { starts.push({ i, t: clock.now() }); return i; })),
    );
    assert.deepEqual(starts.map((s) => s.i), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (let k = 1; k < starts.length; k++) {
      assert.ok(starts[k]!.t - starts[k - 1]!.t >= 500, `gap ${k} too short`);
    }
  });

  test('never more than 2 starts in any 1-second window', async () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(500, clock);
    const times: number[] = [];
    await Promise.all(Array.from({ length: 12 }, () => limiter.run(async () => { times.push(clock.now()); })));
    for (const t0 of times) {
      const inWindow = times.filter((t) => t >= t0 && t < t0 + 1000).length;
      assert.ok(inWindow <= 2, `${inWindow} starts in the second after ${t0}`);
    }
  });

  test('the first request is not delayed', async () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(500, clock);
    const before = clock.now();
    await limiter.run(async () => undefined);
    assert.equal(clock.now(), before);
  });

  test('no wait if enough time has already passed', async () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(500, clock);
    await limiter.run(async () => undefined);
    clock.t += 2000;
    const before = clock.now();
    await limiter.run(async () => undefined);
    assert.equal(clock.now(), before);
  });

  test('a failed request passes its error on and does not stall the queue', async () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(500, clock);
    const failing = limiter.run(async () => { throw new Error('boom'); });
    const next = limiter.run(async () => 'ok');
    await assert.rejects(failing, /boom/);
    assert.equal(await next, 'ok');
  });

  test('returns the value of the task', async () => {
    const limiter = new RateLimiter(500, new FakeClock());
    assert.equal(await limiter.run(async () => 42), 42);
  });

  test('a sleep that wakes early never lets a request start early', async () => {
    const clock = new EarlyWakeClock();
    const limiter = new RateLimiter(500, clock);
    const times: number[] = [];
    await Promise.all(Array.from({ length: 10 }, () => limiter.run(async () => { times.push(clock.now()); })));
    for (let k = 1; k < times.length; k++) assert.ok(times[k]! - times[k - 1]! >= 500, `gap ${k}: ${times[k]! - times[k - 1]!} ms`);
  });
});

describe('rate limiter clock and SEC spacing (2026-12-08: a live run saw two requests under 500 ms apart)', () => {
  test('the real clock is monotonic and sub-millisecond: performance.now(), not the wall clock Date.now()', () => {
    assert.ok(Math.abs(realClock.now() - performance.now()) < 50);
    assert.ok(Math.abs(realClock.now() - Date.now()) > 1_000_000, 'not the wall clock');
  });

  test('the 2-per-second rule is unchanged; requests are spaced 500 ms plus a 20 ms safety margin', () => {
    assert.equal(SEC_MIN_INTERVAL_MS, 500);
    assert.equal(SEC_SPACING_MARGIN_MS, 20);
    assert.equal(SEC_REQUEST_SPACING_MS, SEC_MIN_INTERVAL_MS + SEC_SPACING_MARGIN_MS);
  });

  test('every SEC rate limiter uses SEC_REQUEST_SPACING_MS', () => {
    const root = join(import.meta.dirname, '..', '..');
    for (const f of ['extension/src/background/service-worker.ts', 'tests/support/node-sec-client.ts', 'tests/support/phase2-filings.ts']) {
      const calls = [...readFileSync(join(root, f), 'utf8').matchAll(/new RateLimiter\(([^)]*)\)/g)].map((m) => m[1]);
      assert.ok(calls.length > 0, f);
      for (const arg of calls) assert.equal(arg, 'SEC_REQUEST_SPACING_MS', f);
    }
  });

  test('with the real clock, request starts measured by performance.now() are never under 500 ms apart', async () => {
    const limiter = new RateLimiter(SEC_REQUEST_SPACING_MS);
    const times: number[] = [];
    await Promise.all(Array.from({ length: 7 }, () => limiter.run(async () => { times.push(performance.now()); })));
    for (let k = 1; k < times.length; k++) {
      const gap = times[k]! - times[k - 1]!;
      assert.ok(gap >= SEC_MIN_INTERVAL_MS, `gap ${k}: ${gap.toFixed(3)} ms`);
    }
  });
});
