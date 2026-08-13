import { isGameError } from "@battleship/shared";
import { describe, expect, it, vi } from "vitest";

import { RateLimiter } from "../src/app/rateLimit";
import { hashToken, issueSession, verifyToken } from "../src/app/sessions";

describe("rate limiter (§37.5)", () => {
  it("allows a burst up to the limit and then refuses", () => {
    const limiter = new RateLimiter(3, 60_000);

    expect(limiter.tryConsume("1.2.3.4")).toBe(true);
    expect(limiter.tryConsume("1.2.3.4")).toBe(true);
    expect(limiter.tryConsume("1.2.3.4")).toBe(true);
    expect(limiter.tryConsume("1.2.3.4")).toBe(false);
  });

  it("counts each caller separately", () => {
    const limiter = new RateLimiter(1, 60_000);

    expect(limiter.tryConsume("a")).toBe(true);
    expect(limiter.tryConsume("a")).toBe(false);
    expect(limiter.tryConsume("b")).toBe(true);
  });

  it("refills once the window passes", () => {
    vi.useFakeTimers();
    try {
      const limiter = new RateLimiter(1, 1000);
      expect(limiter.tryConsume("a")).toBe(true);
      expect(limiter.tryConsume("a")).toBe(false);

      vi.advanceTimersByTime(1001);
      expect(limiter.tryConsume("a")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("throws a RATE_LIMITED game error when exhausted", () => {
    const limiter = new RateLimiter(1, 60_000);
    limiter.consumeOrThrow("a");

    try {
      limiter.consumeOrThrow("a");
      throw new Error("Expected the limiter to throw.");
    } catch (error) {
      expect(isGameError(error)).toBe(true);
      if (isGameError(error)) expect(error.code).toBe("RATE_LIMITED");
    }
  });
});

describe("session tokens (§37.3)", () => {
  it("issues a long random token and stores only its hash", () => {
    const first = issueSession();
    const second = issueSession();

    expect(first.token).not.toBe(second.token);
    expect(first.token.length).toBeGreaterThanOrEqual(43);
    expect(first.hash).toHaveLength(64);
    expect(first.hash).not.toContain(first.token);
    expect(hashToken(first.token)).toBe(first.hash);
  });

  it("verifies only the matching token", () => {
    const session = issueSession();

    expect(verifyToken(session.token, session.hash)).toBe(true);
    expect(verifyToken("wrong-token", session.hash)).toBe(false);
    expect(verifyToken(session.token, "not-hex")).toBe(false);
    expect(verifyToken(session.token, "")).toBe(false);
  });
});
