/**
 * First-in, first-out rate limiter: each task starts at least `intervalMs` after the previous one.
 * With 500 ms that is at most 2 starts in any one-second window; the SEC client uses SEC_REQUEST_SPACING_MS (520 ms).
 * Tasks may overlap once started; only their start times are spaced.
 *
 * Time comes from a monotonic clock (performance.now), never the wall clock, which can jump and only counts whole
 * milliseconds. A sleep can wake early (Node computes timer deadlines from a cached loop time), so after every sleep the
 * clock is checked again before a task may start.
 */
export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export class RateLimiter {
  readonly #intervalMs: number;
  readonly #clock: Clock;
  #nextStart = -Infinity;
  /** Resolves when the previous task has been given its start slot. */
  #tail: Promise<void> = Promise.resolve();

  constructor(intervalMs: number, clock: Clock = realClock) {
    this.#intervalMs = intervalMs;
    this.#clock = clock;
  }

  run<T>(task: () => Promise<T>): Promise<T> {
    const turn = this.#tail.then(() => this.#waitForSlot());
    this.#tail = turn; // #waitForSlot never rejects, so the chain can't break
    return turn.then(task);
  }

  async #waitForSlot(): Promise<void> {
    for (let wait = this.#nextStart - this.#clock.now(); wait > 0; wait = this.#nextStart - this.#clock.now()) {
      await this.#clock.sleep(wait);
    }
    this.#nextStart = this.#clock.now() + this.#intervalMs;
  }
}
