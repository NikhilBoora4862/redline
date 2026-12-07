import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter, type Clock } from '../../extension/src/background/rate-limiter.ts';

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
});
