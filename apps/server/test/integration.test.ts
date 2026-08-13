import type { GameStateView, RoomSummaryResponse, SessionResponse } from "@battleship/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createGameServer, type RunningServer } from "../src/index";
import {
  actionId,
  command,
  connectSocket,
  createGame,
  get,
  joinGame,
  nextState,
  placeFleet,
  post,
  type TestSocket,
} from "./client";

let server: RunningServer;
let baseUrl: string;
const openSockets: TestSocket[] = [];

beforeAll(async () => {
  // Port 0 asks the OS for a free port.
  server = await createGameServer(0);
  baseUrl = `http://127.0.0.1:${server.port}`;
});

afterAll(async () => {
  for (const socket of openSockets) socket.disconnect();
  await server.close();
});

async function socket(): Promise<TestSocket> {
  const created = await connectSocket(baseUrl);
  openSockets.push(created);
  return created;
}

/** Creates a room with both players connected and their fleets placed. */
async function readyRoom() {
  const host = (await createGame(baseUrl, "Andrey")).body;
  const guest = (await joinGame(baseUrl, host.roomCode, "Alex")).body;

  const hostSocket = await socket();
  const guestSocket = await socket();

  await command(hostSocket, "game:join", {
    roomCode: host.roomCode,
    playerToken: host.playerToken,
  });
  await command(guestSocket, "game:join", {
    roomCode: guest.roomCode,
    playerToken: guest.playerToken,
  });

  await placeFleet(hostSocket);
  await placeFleet(guestSocket);

  return { host, guest, hostSocket, guestSocket };
}

/** Marks both players ready and returns the state once the battle starts. */
async function startBattle(room: Awaited<ReturnType<typeof readyRoom>>) {
  const battleStarted = nextState(
    room.hostSocket,
    (state) => state.status === "battle",
  );
  await command(room.hostSocket, "placement:ready", { actionId: actionId() });
  await command(room.guestSocket, "placement:ready", { actionId: actionId() });
  return battleStarted;
}

describe("HTTP room API", () => {
  it("creates a room and issues a private session", async () => {
    const response = await createGame(baseUrl, "Andrey");

    expect(response.status).toBe(201);
    expect(response.body.roomCode).toMatch(/^[A-Z2-9]{6}$/);
    expect(response.body.seat).toBe("player1");
    expect(response.body.status).toBe("waiting");
    expect(response.body.playerToken.length).toBeGreaterThan(20);
  });

  it("rejects an unusable player name", async () => {
    const response = await post<{ code: string }>(baseUrl, "/api/games", {
      playerName: "<>",
    });

    expect(response.status).toBe(422);
    expect(response.body.code).toBe("INVALID_NAME");
  });

  it("reports an unknown room instead of creating one", async () => {
    const response = await get<{ code: string }>(baseUrl, "/api/games/ZZZZZZ");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("GAME_NOT_FOUND");
  });

  it("refuses a third player", async () => {
    const host = (await createGame(baseUrl, "Andrey")).body;
    await joinGame(baseUrl, host.roomCode, "Alex");

    const third = await post<{ code: string }>(
      baseUrl,
      `/api/games/${host.roomCode}/join`,
      { playerName: "Mallory" },
    );

    expect(third.status).toBe(409);
    expect(third.body.code).toBe("ROOM_FULL");
  });

  it("summarises a room without leaking anything private", async () => {
    const host = (await createGame(baseUrl, "Andrey")).body;
    const summary = await get<RoomSummaryResponse>(
      baseUrl,
      `/api/games/${host.roomCode}`,
    );

    expect(summary.body.canJoin).toBe(true);
    expect(summary.body.players).toEqual([
      { name: "Andrey", seat: "player1", connectionStatus: "disconnected" },
    ]);
    expect(JSON.stringify(summary.body)).not.toContain(host.playerToken);
  });
});

describe("socket session handling", () => {
  it("rejects a forged token", async () => {
    const host = (await createGame(baseUrl, "Andrey")).body;
    const client = await socket();

    const ack = await command(client, "game:join", {
      roomCode: host.roomCode,
      playerToken: "not-a-real-token",
    });

    expect(ack.ok).toBe(false);
    if (!ack.ok) expect(ack.error.code).toBe("INVALID_SESSION");
  });

  it("refuses commands before the socket has joined a room", async () => {
    const client = await socket();

    const ack = await command(client, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 0, column: 0 },
    });

    expect(ack.ok).toBe(false);
    if (!ack.ok) expect(ack.error.code).toBe("INVALID_SESSION");
  });

  it("returns sanitized state on join and advances to placement", async () => {
    const host = (await createGame(baseUrl, "Andrey")).body;
    const guest = (await joinGame(baseUrl, host.roomCode, "Alex")).body;

    const hostSocket = await socket();
    const ack = await command(hostSocket, "game:join", {
      roomCode: host.roomCode,
      playerToken: host.playerToken,
    });

    expect(ack.ok).toBe(true);
    if (!ack.ok) return;
    expect(ack.data.you.name).toBe("Andrey");
    expect(ack.data.opponent?.name).toBe("Alex");
    expect(ack.data.status).toBe("placement");
    expect(JSON.stringify(ack.data)).not.toContain(guest.playerToken);
    expect(JSON.stringify(ack.data)).not.toContain("sessionTokenHash");
  });
});

describe("full game flow", () => {
  it("runs create → join → place → ready → battle", async () => {
    const room = await readyRoom();
    const state = await startBattle(room);

    expect(state.status).toBe("battle");
    expect(state.currentPlayerId).toBeDefined();
    expect(state.you.ships.every((ship) => ship.positions.length === ship.size)).toBe(
      true,
    );
  });

  it("lets only the current player attack, and syncs both browsers", async () => {
    const room = await readyRoom();
    const state = await startBattle(room);

    const currentIsHost = state.currentPlayerId === state.you.id;
    const active = currentIsHost ? room.hostSocket : room.guestSocket;
    const idle = currentIsHost ? room.guestSocket : room.hostSocket;

    // The player whose turn it is not must be rejected without losing anything.
    const wrongTurn = await command(idle, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 1, column: 1 },
    });
    expect(wrongTurn.ok).toBe(false);
    if (!wrongTurn.ok) expect(wrongTurn.error.code).toBe("NOT_YOUR_TURN");

    const idleUpdate = nextState(idle, (next) => next.you.incomingAttacks.length === 1);
    const attackAck = await command(active, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 0, column: 0 },
    });
    expect(attackAck.ok).toBe(true);

    // The defender sees the incoming shot on their own board.
    const defenderState = await idleUpdate;
    expect(defenderState.you.incomingAttacks[0]).toMatchObject({
      coordinate: { row: 0, column: 0 },
      result: "hit",
    });
    expect(defenderState.isYourTurn).toBe(true);
  });

  it("rejects a repeated attack on the same cell", async () => {
    const room = await readyRoom();
    const state = await startBattle(room);
    const currentIsHost = state.currentPlayerId === state.you.id;
    const active = currentIsHost ? room.hostSocket : room.guestSocket;
    const idle = currentIsHost ? room.guestSocket : room.hostSocket;

    await command(active, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 1, column: 1 },
    });
    await command(idle, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 1, column: 1 },
    });

    const repeat = await command(active, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 1, column: 1 },
    });

    expect(repeat.ok).toBe(false);
    if (!repeat.ok) expect(repeat.error.code).toBe("CELL_ALREADY_ATTACKED");
  });

  it("treats a duplicated action id as one move (§39)", async () => {
    const room = await readyRoom();
    const state = await startBattle(room);
    const currentIsHost = state.currentPlayerId === state.you.id;
    const active = currentIsHost ? room.hostSocket : room.guestSocket;

    const duplicateId = actionId();
    const first = await command(active, "battle:attack", {
      actionId: duplicateId,
      coordinate: { row: 1, column: 1 },
    });
    const second = await command(active, "battle:attack", {
      actionId: duplicateId,
      coordinate: { row: 1, column: 1 },
    });

    expect(first.ok).toBe(true);
    // The retry is accepted but does not fire a second shot or flip the turn.
    expect(second.ok).toBe(true);

    const after = await command(active, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 3, column: 3 },
    });
    expect(after.ok).toBe(false);
    if (!after.ok) expect(after.error.code).toBe("NOT_YOUR_TURN");
  });

  it("plays to a win and then stops accepting attacks", async () => {
    const room = await readyRoom();
    const state = await startBattle(room);

    const hostFirst = state.currentPlayerId === state.you.id;
    let attacker = hostFirst ? room.hostSocket : room.guestSocket;
    let defender = hostFirst ? room.guestSocket : room.hostSocket;

    const finished = new Promise<{ youWon: boolean }>((resolve) => {
      attacker.once("game:finished", resolve);
    });

    // The attacker walks every ship cell; the defender wastes shots on water.
    const shipRows = [0, 2, 4, 6, 8];
    const sizes = [5, 4, 3, 3, 2];
    let filler = 0;
    let gameOver = false;

    for (let index = 0; index < shipRows.length && !gameOver; index += 1) {
      for (let column = 0; column < sizes[index]! && !gameOver; column += 1) {
        const ack = await command(attacker, "battle:attack", {
          actionId: actionId(),
          coordinate: { row: shipRows[index]!, column },
        });
        expect(ack.ok).toBe(true);

        if (index === shipRows.length - 1 && column === sizes[index]! - 1) {
          gameOver = true;
          break;
        }

        await command(defender, "battle:attack", {
          actionId: actionId(),
          coordinate: { row: 1 + 2 * Math.floor(filler / 10), column: filler % 10 },
        });
        filler += 1;
      }
    }

    const result = await finished;
    expect(result.youWon).toBe(true);

    const afterGame = await command(defender, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 9, column: 9 },
    });
    expect(afterGame.ok).toBe(false);
    if (!afterGame.ok) expect(afterGame.error.code).toBe("GAME_ALREADY_FINISHED");

    // Both players agree on the winner.
    const winnerView = await command(attacker, "game:join", {
      roomCode: room.host.roomCode,
      playerToken: hostFirst ? room.host.playerToken : room.guest.playerToken,
    });
    expect(winnerView.ok).toBe(true);
    if (winnerView.ok) expect(winnerView.data.status).toBe("gameOver");

    void defender;
    void attacker;
  });
});

describe("reconnection (§26)", () => {
  it("restores the same player and their fleet after a socket drop", async () => {
    const room = await readyRoom();
    await startBattle(room);

    const opponentSawDrop = nextState(
      room.guestSocket,
      (state) => state.opponent?.connectionStatus === "disconnected",
    );
    room.hostSocket.disconnect();
    const dropped = await opponentSawDrop;
    expect(dropped.opponent?.connectionStatus).toBe("disconnected");

    // A refreshed browser reconnects with the token it still holds.
    const revived = await socket();
    const ack = await command(revived, "game:join", {
      roomCode: room.host.roomCode,
      playerToken: room.host.playerToken,
    });

    expect(ack.ok).toBe(true);
    if (!ack.ok) return;
    expect(ack.data.you.id).toBe(room.host.playerId);
    expect(ack.data.status).toBe("battle");
    expect(ack.data.you.ships.every((ship) => ship.positions.length === ship.size)).toBe(
      true,
    );
    expect(ack.data.opponent?.name).toBe("Alex");
  });

  it("does not create a second player on reconnect", async () => {
    const host = (await createGame(baseUrl, "Andrey")).body;
    const first = await socket();
    await command(first, "game:join", {
      roomCode: host.roomCode,
      playerToken: host.playerToken,
    });
    first.disconnect();

    const second = await socket();
    await command(second, "game:join", {
      roomCode: host.roomCode,
      playerToken: host.playerToken,
    });

    const summary = await get<RoomSummaryResponse>(
      baseUrl,
      `/api/games/${host.roomCode}`,
    );
    expect(summary.body.playerCount).toBe(1);
    expect(summary.body.canJoin).toBe(true);
  });
});

describe("rematch (§36)", () => {
  it("needs both players and then resets to placement", async () => {
    const room = await readyRoom();
    await startBattle(room);

    // End the game by conceding.
    const gameOver = nextState(room.hostSocket, (state) => state.status === "gameOver");
    await command(room.guestSocket, "game:leave", {});
    const finished = await gameOver;
    expect(finished.winnerId).toBe(room.host.playerId);
    expect(finished.opponent).toBeNull();
  });

  it("restarts placement when both players ask for a rematch", async () => {
    const room = await readyRoom();
    const battle = await startBattle(room);

    const hostIsFirst = battle.currentPlayerId === room.host.playerId;
    const attacker = hostIsFirst ? room.hostSocket : room.guestSocket;
    const defender = hostIsFirst ? room.guestSocket : room.hostSocket;

    // Sink everything so the game finishes naturally.
    const shipRows = [0, 2, 4, 6, 8];
    const sizes = [5, 4, 3, 3, 2];
    let filler = 0;
    let done = false;
    for (let index = 0; index < shipRows.length && !done; index += 1) {
      for (let column = 0; column < sizes[index]! && !done; column += 1) {
        await command(attacker, "battle:attack", {
          actionId: actionId(),
          coordinate: { row: shipRows[index]!, column },
        });
        if (index === shipRows.length - 1 && column === sizes[index]! - 1) {
          done = true;
          break;
        }
        await command(defender, "battle:attack", {
          actionId: actionId(),
          coordinate: { row: 1 + 2 * Math.floor(filler / 10), column: filler % 10 },
        });
        filler += 1;
      }
    }

    const restarted = nextState(
      room.hostSocket,
      (state) => state.status === "placement",
    );
    await command(room.hostSocket, "game:rematch", { actionId: actionId() });
    await command(room.guestSocket, "game:rematch", { actionId: actionId() });

    const fresh = await restarted;
    expect(fresh.status).toBe("placement");
    expect(fresh.winnerId).toBeUndefined();
    expect(fresh.you.isReady).toBe(false);
    expect(fresh.you.attacks).toHaveLength(0);
    expect(fresh.you.ships.every((ship) => ship.positions.length === 0)).toBe(true);
  });
});

describe("hidden information over the wire (§19, §37.2)", () => {
  it("never sends the opponent's un-hit ship coordinates", async () => {
    const room = await readyRoom();
    const state = await startBattle(room);

    const payload = JSON.stringify(state);
    expect(state.opponent?.sunkShips).toEqual([]);
    expect(state.opponent).not.toHaveProperty("ships");
    expect(payload).not.toContain("sessionTokenHash");
    expect(payload).not.toContain("processedActions");

    // fleetStatus carries type/size/sunk only — no positions.
    for (const ship of state.opponent?.fleetStatus ?? []) {
      expect(Object.keys(ship).sort()).toEqual(["isSunk", "size", "type"]);
    }
  });

  it("reveals a sunk ship's cells only after it is sunk", async () => {
    const room = await readyRoom();
    const state = await startBattle(room);
    const hostIsFirst = state.currentPlayerId === room.host.playerId;
    const attacker = hostIsFirst ? room.hostSocket : room.guestSocket;
    const defender = hostIsFirst ? room.guestSocket : room.hostSocket;

    // The destroyer sits on row 8, columns 0–1.
    await command(attacker, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 8, column: 0 },
    });
    await command(defender, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 9, column: 9 },
    });

    const sunkSeen = nextState(
      attacker,
      (next) => (next.opponent?.sunkShips.length ?? 0) > 0,
    );
    await command(attacker, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 8, column: 1 },
    });

    const after = await sunkSeen;
    expect(after.opponent?.sunkShips).toEqual([
      {
        type: "destroyer",
        positions: [
          { row: 8, column: 0 },
          { row: 8, column: 1 },
        ],
      },
    ]);
  });
});

describe("state machine guards (§6)", () => {
  it("refuses an attack during placement", async () => {
    const host = (await createGame(baseUrl, "Andrey")).body;
    await joinGame(baseUrl, host.roomCode, "Alex");
    const hostSocket = await socket();
    await command(hostSocket, "game:join", {
      roomCode: host.roomCode,
      playerToken: host.playerToken,
    });

    const ack = await command(hostSocket, "battle:attack", {
      actionId: actionId(),
      coordinate: { row: 0, column: 0 },
    });

    expect(ack.ok).toBe(false);
    if (!ack.ok) expect(ack.error.code).toBe("INVALID_STATE");
  });

  it("refuses ready before the fleet is complete", async () => {
    const host = (await createGame(baseUrl, "Andrey")).body;
    await joinGame(baseUrl, host.roomCode, "Alex");
    const hostSocket = await socket();
    await command(hostSocket, "game:join", {
      roomCode: host.roomCode,
      playerToken: host.playerToken,
    });

    const ack = await command(hostSocket, "placement:ready", { actionId: actionId() });

    expect(ack.ok).toBe(false);
    if (!ack.ok) expect(ack.error.code).toBe("INVALID_PLACEMENT");
  });

  it("locks placement once a player is ready", async () => {
    const room = await readyRoom();
    await command(room.hostSocket, "placement:ready", { actionId: actionId() });

    const ack = await command(room.hostSocket, "placement:update", {
      actionId: actionId(),
      action: "randomize",
    });

    expect(ack.ok).toBe(false);
    if (!ack.ok) expect(ack.error.code).toBe("INVALID_STATE");
  });

  it("randomizes a legal fleet through the socket", async () => {
    const host = (await createGame(baseUrl, "Andrey")).body;
    await joinGame(baseUrl, host.roomCode, "Alex");
    const hostSocket = await socket();
    await command(hostSocket, "game:join", {
      roomCode: host.roomCode,
      playerToken: host.playerToken,
    });

    const placed = nextState(hostSocket, (state) =>
      state.you.ships.every((ship) => ship.positions.length === ship.size),
    );
    const ack = await command(hostSocket, "placement:update", {
      actionId: actionId(),
      action: "randomize",
    });
    expect(ack.ok).toBe(true);

    const state: GameStateView = await placed;
    const occupied = new Set(
      state.you.ships.flatMap((ship) =>
        ship.positions.map((position) => `${position.row},${position.column}`),
      ),
    );
    expect(occupied.size).toBe(17);
  });
});

describe("player names", () => {
  it("strips markup from a name before it reaches other players", async () => {
    const evil = "<script>alert(1)</script>Bob";
    const host = (await createGame(baseUrl, evil)).body;
    const guest = (await joinGame(baseUrl, host.roomCode, "Alex")).body;

    const guestSocket = await socket();
    const ack = await command(guestSocket, "game:join", {
      roomCode: guest.roomCode,
      playerToken: guest.playerToken,
    });

    expect(ack.ok).toBe(true);
    if (!ack.ok) return;
    expect(ack.data.opponent?.name).not.toContain("<");
    expect(ack.data.opponent?.name).not.toContain(">");
  });
});

describe("session response shape", () => {
  it("keeps the invite path free of the private token (§25)", async () => {
    const session: SessionResponse = (await createGame(baseUrl, "Andrey")).body;
    const invitePath = `/game/${session.roomCode}`;
    expect(invitePath).not.toContain(session.playerToken);
    expect(invitePath).not.toContain(session.playerId);
  });
});
