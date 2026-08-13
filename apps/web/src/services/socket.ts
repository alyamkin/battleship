import type {
  Ack,
  ClientToServerEvents,
  ServerToClientEvents,
} from "@battleship/shared";
import {
  io,
  type ManagerOptions,
  type Socket,
  type SocketOptions,
} from "socket.io-client";

import { SERVER_URL } from "./api";

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: GameSocket | null = null;

/** One shared connection per tab; Socket.IO handles the reconnect back-off. */
export function getSocket(): GameSocket {
  if (!socket) {
    const options: Partial<ManagerOptions & SocketOptions> = {
      autoConnect: false,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000,
      // Keep trying: a laptop waking from sleep should rejoin its game (§26).
      reconnectionAttempts: Infinity,
    };

    // No URL means the page's own origin, which the dev proxy (or the server's
    // own static hosting) forwards to the backend.
    socket = SERVER_URL ? io(SERVER_URL, options) : io(options);
  }
  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
}

/** Promise wrapper around a command + its acknowledgement. */
export function emitCommand<E extends keyof ClientToServerEvents>(
  event: E,
  payload: Parameters<ClientToServerEvents[E]>[0],
  timeoutMs = 8000,
): Promise<Ack<unknown>> {
  const active = getSocket();

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({
        ok: false,
        error: { code: "INTERNAL_ERROR", message: "The server did not respond." },
      });
    }, timeoutMs);

    const handler = (response: Ack<unknown>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(response);
    };

    // socket.io's typed emit cannot express "payload + ack" generically here.
    (active.emit as (name: string, data: unknown, ack: unknown) => void)(
      event as string,
      payload,
      handler,
    );
  });
}

/** Action ids make a retried or duplicated command a no-op server-side (§39). */
export function newActionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
