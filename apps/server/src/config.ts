function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function listFromEnv(name: string, fallback: string[]): string[] {
  const raw = process.env[name];
  if (!raw) return fallback;
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Allowed browser origins. `*` reflects whatever origin asks, which is what you
 * want when the client is served from an address you cannot predict — a laptop's
 * LAN IP, for instance. Same-origin setups (the Vite proxy, or the server
 * hosting the built client) never consult this at all.
 */
function corsOrigins(): string[] | boolean {
  const raw = process.env.CORS_ORIGINS;
  if (raw?.trim() === "*") return true;
  return listFromEnv("CORS_ORIGINS", [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ]);
}

export const config = {
  port: intFromEnv("PORT", 4000),
  /** Set HOST=127.0.0.1 to refuse connections from other machines. */
  host: process.env.HOST ?? "0.0.0.0",
  corsOrigins: corsOrigins(),
  /** Serve apps/web/dist when it exists, so one port serves the whole game. */
  serveWeb: process.env.SERVE_WEB !== "false",
  /** How long an abandoned room is kept before being swept (§27). */
  gameTtlMs: intFromEnv("GAME_TTL_MINUTES", 120) * 60_000,
  sweepIntervalMs: intFromEnv("SWEEP_INTERVAL_MINUTES", 5) * 60_000,
  rateLimits: {
    /** Room creation per IP (§37.5). */
    createGame: { limit: intFromEnv("RL_CREATE", 20), windowMs: 60_000 },
    joinGame: { limit: intFromEnv("RL_JOIN", 40), windowMs: 60_000 },
    /** Socket commands per connection. */
    socketCommands: { limit: intFromEnv("RL_SOCKET", 120), windowMs: 10_000 },
  },
  logLevel: process.env.LOG_LEVEL ?? "info",
} as const;
