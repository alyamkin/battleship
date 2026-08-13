import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Player credentials (§25, §37.3). The raw token is handed to its owner once
 * and never stored: the game keeps only a sha256 digest of it.
 */
export interface IssuedSession {
  token: string;
  hash: string;
}

export function issueSession(): IssuedSession {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Constant-time comparison so a token cannot be guessed byte by byte. */
export function verifyToken(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashToken(token), "hex");
  let expected: Buffer;
  try {
    expected = Buffer.from(expectedHash, "hex");
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
