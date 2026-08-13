import type {
  Ack,
  ClientToServerEvents,
  GameStateView,
  ServerToClientEvents,
  SessionResponse,
} from "@battleship/shared";
import { io, type Socket } from "socket.io-client";

export type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export async function post<T>(
  baseUrl: string,
  path: string,
  body: unknown,
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as T };
}

export async function get<T>(
  baseUrl: string,
  path: string,
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${baseUrl}${path}`);
  return { status: response.status, body: (await response.json()) as T };
}

export function createGame(
  baseUrl: string,
  playerName: string,
  rules?: Record<string, boolean>,
) {
  return post<SessionResponse>(baseUrl, "/api/games", { playerName, rules });
}

export function joinGame(baseUrl: string, roomCode: string, playerName: string) {
  return post<SessionResponse>(baseUrl, `/api/games/${roomCode}/join`, { playerName });
}

export function connectSocket(baseUrl: string): Promise<TestSocket> {
  const socket: TestSocket = io(baseUrl, {
    transports: ["websocket"],
    forceNew: true,
    reconnection: false,
  });
  return new Promise((resolve, reject) => {
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}

/** Emits a command and resolves with the server's acknowledgement. */
export function command<E extends keyof ClientToServerEvents>(
  socket: TestSocket,
  event: E,
  payload: Parameters<ClientToServerEvents[E]>[0],
): Promise<Ack<GameStateView>> {
  return new Promise((resolve) => {
    (socket.emit as (name: string, data: unknown, ack: unknown) => void)(
      event as string,
      payload,
      resolve,
    );
  });
}

/** Resolves with the next `game:state` matching an optional predicate. */
export function nextState(
  socket: TestSocket,
  predicate: (state: GameStateView) => boolean = () => true,
  timeoutMs = 4000,
): Promise<GameStateView> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off("game:state", handler);
      reject(new Error("Timed out waiting for game:state"));
    }, timeoutMs);

    const handler = (state: GameStateView) => {
      if (!predicate(state)) return;
      clearTimeout(timer);
      socket.off("game:state", handler);
      resolve(state);
    };
    socket.on("game:state", handler);
  });
}

let actionCounter = 0;
export function actionId(): string {
  actionCounter += 1;
  return `test-action-${actionCounter}`;
}

/** The fixed layout used by the engine tests: one ship per even row. */
export const FIXED_ROWS = [0, 2, 4, 6, 8] as const;
export const FIXED_FLEET = [
  { shipType: "carrier", row: 0 },
  { shipType: "battleship", row: 2 },
  { shipType: "cruiser", row: 4 },
  { shipType: "submarine", row: 6 },
  { shipType: "destroyer", row: 8 },
] as const;

export async function placeFleet(socket: TestSocket): Promise<void> {
  for (const ship of FIXED_FLEET) {
    const ack = await command(socket, "placement:update", {
      actionId: actionId(),
      action: "place",
      shipType: ship.shipType,
      start: { row: ship.row, column: 0 },
      orientation: "horizontal",
    });
    if (!ack.ok) throw new Error(`Placement failed: ${ack.error.code}`);
  }
}
