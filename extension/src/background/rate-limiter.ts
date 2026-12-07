/**
 * First-in, first-out rate limiter: each task starts at least `intervalMs` after the previous one.
 * With 500 ms that is at most 2 starts in any one-second window.
 * Tasks may overlap once started; only their start times are spaced.
 */
export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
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
    const wait = this.#nextStart - this.#clock.now();
    if (wait > 0) await this.#clock.sleep(wait);
    this.#nextStart = this.#clock.now() + this.#intervalMs;
  }
}
