import { GameError } from "@battleship/shared";

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window counter (§37.5). Deliberately simple and in-process: it protects
 * against event spam and accidental retry storms, not against a distributed
 * attacker — that belongs at the edge.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Returns false when the caller has exhausted its window. */
  tryConsume(key: string): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      this.sweep(now);
      return true;
    }

    if (bucket.count >= this.limit) return false;
    bucket.count += 1;
    return true;
  }

  consumeOrThrow(key: string, message = "Too many requests. Slow down."): void {
    if (!this.tryConsume(key)) {
      throw new GameError("RATE_LIMITED", message);
    }
  }

  forget(key: string): void {
    this.buckets.delete(key);
  }

  private sweep(now: number): void {
    if (this.buckets.size < 5000) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }
}
