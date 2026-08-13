import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import cors from "cors";
import express from "express";
import { Server } from "socket.io";

import { GameService } from "./app/gameService";
import { config } from "./config";
import { InMemoryGameRepository } from "./infra/gameRepository";
import { createApiRouter, errorHandler } from "./http/routes";
import { logger } from "./logger";
import { registerGateway, type GameServer } from "./ws/gateway";

/**
 * Serves `apps/web/dist` when it has been built, with an SPA fallback so
 * `/game/:roomCode` resolves to index.html. This lets `npm run build && npm
 * start` serve the whole game from a single port — the simplest way to play
 * across a network.
 */
function serveBuiltClient(app: express.Express): void {
  if (!config.serveWeb) return;

  const here = dirname(fileURLToPath(import.meta.url));
  const webDist = resolve(here, "../../web/dist");
  if (!existsSync(join(webDist, "index.html"))) return;

  app.use(express.static(webDist));
  app.use((request, response, next) => {
    if (request.method !== "GET" || request.path.startsWith("/api")) {
      next();
      return;
    }
    response.sendFile(join(webDist, "index.html"));
  });

  logger.info("serving built client", { path: webDist });
}

export interface RunningServer {
  port: number;
  service: GameService;
  close: () => Promise<void>;
}

/**
 * Wires the transport layer to the application layer. Exported so integration
 * tests can start a real server on an ephemeral port.
 */
export function createGameServer(port = config.port): Promise<RunningServer> {
  const repository = new InMemoryGameRepository();
  const service = new GameService(repository);

  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(express.json({ limit: "16kb" }));
  app.use("/api", createApiRouter(service));
  serveBuiltClient(app);
  app.use(errorHandler);

  const httpServer = createServer(app);
  const io: GameServer = new Server(httpServer, {
    cors: { origin: config.corsOrigins, credentials: true },
    // Give a refreshing or briefly offline player room to come back (§43).
    pingTimeout: 20_000,
    connectionStateRecovery: {
      maxDisconnectionDuration: 60_000,
      skipMiddlewares: false,
    },
  });

  registerGateway(io, service);

  const sweeper = setInterval(() => {
    try {
      service.sweepStaleGames();
    } catch (error) {
      logger.error("sweep failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, config.sweepIntervalMs);
  sweeper.unref?.();

  return new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(port, config.host, () => {
      const address = httpServer.address();
      const actualPort = typeof address === "object" && address ? address.port : port;
      logger.info("server listening", {
        port: actualPort,
        host: config.host,
        origins: config.corsOrigins,
      });

      resolve({
        port: actualPort,
        service,
        close: async () => {
          clearInterval(sweeper);
          await io.close();
          await new Promise<void>((done) => httpServer.close(() => done()));
        },
      });
    });
  });
}

// Only auto-start when executed directly, not when imported by a test.
const isDirectRun = process.argv[1]?.includes("apps/server/src/index");
if (isDirectRun) {
  createGameServer().catch((error: unknown) => {
    logger.error("failed to start", {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  });
}
