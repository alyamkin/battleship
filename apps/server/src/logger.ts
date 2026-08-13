import { config } from "./config";

type Level = "debug" | "info" | "warn" | "error";

const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = ORDER[(config.logLevel as Level) in ORDER ? (config.logLevel as Level) : "info"];

/** Keys that must never reach a log line (§47). */
const REDACTED_KEYS = new Set([
  "playerToken",
  "token",
  "sessionTokenHash",
  "cookie",
  "authorization",
]);

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = REDACTED_KEYS.has(key) ? "[redacted]" : redact(entry);
    }
    return output;
  }
  return value;
}

function write(level: Level, message: string, context?: Record<string, unknown>): void {
  if (ORDER[level] < threshold) return;
  const line = {
    time: new Date().toISOString(),
    level,
    message,
    ...(context ? (redact(context) as Record<string, unknown>) : {}),
  };
  const target = level === "error" ? console.error : console.log;
  target(JSON.stringify(line));
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) => write("debug", message, context),
  info: (message: string, context?: Record<string, unknown>) => write("info", message, context),
  warn: (message: string, context?: Record<string, unknown>) => write("warn", message, context),
  error: (message: string, context?: Record<string, unknown>) => write("error", message, context),
};
