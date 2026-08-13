import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/**/test/**/*.test.ts",
      "apps/server/test/**/*.test.ts",
    ],
    environment: "node",
    testTimeout: 15000,
    hookTimeout: 15000,
    env: {
      // The suite creates far more rooms per minute from one address than a
      // real player would. Rate limiting itself is covered in rateLimit.test.ts.
      RL_CREATE: "10000",
      RL_JOIN: "10000",
      RL_SOCKET: "10000",
      LOG_LEVEL: "error",
    },
  },
});
