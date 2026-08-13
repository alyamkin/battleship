import { ERROR_STATUS, isGameError } from "@battleship/shared";
import { Router, type NextFunction, type Request, type Response } from "express";

import { RateLimiter } from "../app/rateLimit";
import type { GameService } from "../app/gameService";
import { config } from "../config";
import { logger } from "../logger";

function clientKey(request: Request): string {
  return request.ip ?? request.socket.remoteAddress ?? "unknown";
}

export function createApiRouter(service: GameService): Router {
  const router = Router();
  const createLimiter = new RateLimiter(
    config.rateLimits.createGame.limit,
    config.rateLimits.createGame.windowMs,
  );
  const joinLimiter = new RateLimiter(
    config.rateLimits.joinGame.limit,
    config.rateLimits.joinGame.windowMs,
  );

  router.get("/health", (_request, response) => {
    response.json({ ok: true });
  });

  /** POST /api/games — create a private room and become Player 1 (§28). */
  router.post("/games", (request, response, next) => {
    try {
      createLimiter.consumeOrThrow(
        clientKey(request),
        "Too many games created. Try again in a minute.",
      );
      const body = (request.body ?? {}) as Record<string, unknown>;
      const rules = parseRules(body.rules);
      response.status(201).json(service.createRoom(body.playerName, rules));
    } catch (error) {
      next(error);
    }
  });

  /** POST /api/games/:roomCode/join — take the free seat. */
  router.post("/games/:roomCode/join", (request, response, next) => {
    try {
      joinLimiter.consumeOrThrow(
        clientKey(request),
        "Too many join attempts. Try again in a minute.",
      );
      const body = (request.body ?? {}) as Record<string, unknown>;
      response.status(200).json(service.joinRoom(request.params.roomCode, body.playerName));
    } catch (error) {
      next(error);
    }
  });

  /** GET /api/games/:roomCode — public room summary, used before joining. */
  router.get("/games/:roomCode", (request, response, next) => {
    try {
      response.json(service.getRoomSummary(request.params.roomCode));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

function parseRules(raw: unknown): { allowAdjacentShips?: boolean; hitGrantsExtraTurn?: boolean } {
  if (typeof raw !== "object" || raw === null) return {};
  const input = raw as Record<string, unknown>;
  const rules: { allowAdjacentShips?: boolean; hitGrantsExtraTurn?: boolean } = {};
  if (typeof input.allowAdjacentShips === "boolean") {
    rules.allowAdjacentShips = input.allowAdjacentShips;
  }
  if (typeof input.hitGrantsExtraTurn === "boolean") {
    rules.hitGrantsExtraTurn = input.hitGrantsExtraTurn;
  }
  return rules;
}

/** Translates engine errors into HTTP responses with stable codes (§31). */
export function errorHandler(
  error: unknown,
  request: Request,
  response: Response,
  _next: NextFunction,
): void {
  if (isGameError(error)) {
    const status = ERROR_STATUS[error.code];
    if (status >= 500) {
      logger.error("request failed", { path: request.path, code: error.code });
    } else {
      logger.warn("request rejected", { path: request.path, code: error.code });
    }
    response.status(status).json({ code: error.code, message: error.message });
    return;
  }

  logger.error("unhandled request error", {
    path: request.path,
    error: error instanceof Error ? error.message : String(error),
  });
  response.status(500).json({ code: "INTERNAL_ERROR", message: "Something went wrong." });
}
