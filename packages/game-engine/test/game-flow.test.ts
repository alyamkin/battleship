import { describe, expect, it } from "vitest";

import {
  attack,
  createGame,
  joinGame,
  leaveGame,
  markPlayerReady,
  requestRematch,
  setConnectionStatus,
  toGameStateView,
} from "../src/index";
import {
  battleGame,
  expectGameError,
  makeDeps,
  placeFixedFleet,
  seatedGame,
} from "./helpers";

describe("game lifecycle", () => {
  it("walks the state machine from creation to battle", () => {
    const deps = makeDeps([0]);
    const { game, player: host } = createGame(
      { roomCode: "K7F4Q2", playerName: "Andrey", sessionTokenHash: "h1" },
      deps,
    );
    expect(game.status).toBe("waiting");

    const guest = joinGame(game, { playerName: "Alex", sessionTokenHash: "h2" }, deps);
    expect(game.status).toBe("placement");
    expect(guest.seat).toBe("player2");

    placeFixedFleet(game, host.id, deps);
    markPlayerReady(game, host.id, deps);
    expect(game.status).toBe("waitingForReady");

    placeFixedFleet(game, guest.id, deps);
    markPlayerReady(game, guest.id, deps);
    expect(game.status).toBe("battle");
    expect(game.currentPlayerId).toBe(host.id);
    expect(game.startedAt).toBeDefined();
  });

  it("refuses a third player", () => {
    const { game, deps } = seatedGame();

    expectGameError(
      () => joinGame(game, { playerName: "Mallory", sessionTokenHash: "h3" }, deps),
      "ROOM_FULL",
    );
  });

  it("refuses attacks before the battle starts", () => {
    const { game, host, deps } = seatedGame();

    expectGameError(() => attack(game, host.id, { row: 0, column: 0 }, deps), "INVALID_STATE");
  });

  it("tracks connection status without touching the game state", () => {
    const { game, host, guest, deps } = battleGame();

    setConnectionStatus(game, guest.id, "disconnected", deps);
    expect(toGameStateView(game, host.id).opponent!.connectionStatus).toBe("disconnected");
    expect(game.status).toBe("battle");
    expect(game.currentPlayerId).toBe(host.id);

    setConnectionStatus(game, guest.id, "connected", deps);
    expect(toGameStateView(game, host.id).opponent!.connectionStatus).toBe("connected");
  });

  it("bumps the version on every accepted mutation", () => {
    const { game, host, deps } = battleGame();
    const before = game.version;

    attack(game, host.id, { row: 1, column: 1 }, deps);
    expect(game.version).toBeGreaterThan(before);
  });
});

describe("leaving", () => {
  it("hands the win to the opponent when someone walks out of a battle", () => {
    const { game, host, guest, deps } = battleGame();

    attack(game, host.id, { row: 0, column: 0 }, deps);
    leaveGame(game, guest.id, deps);

    expect(game.status).toBe("gameOver");
    expect(game.winnerId).toBe(host.id);
    expect(game.players.filter(Boolean)).toHaveLength(1);
  });

  it("frees the seat when someone leaves during placement", () => {
    const { game, host, guest, deps } = seatedGame();
    placeFixedFleet(game, host.id, deps);

    leaveGame(game, guest.id, deps);

    expect(game.status).toBe("waiting");
    expect(game.winnerId).toBeUndefined();
    expect(host.ships.every((ship) => ship.positions.length === 0)).toBe(true);
  });
});

describe("rematch", () => {
  it("restarts placement once both sides accept", () => {
    const { game, host, guest, deps } = battleGame();

    // Sinking a whole fleet is covered in battle.test.ts; end the game directly.
    game.status = "gameOver";
    game.winnerId = host.id;
    game.currentPlayerId = undefined;

    expect(requestRematch(game, host.id, deps).started).toBe(false);
    expect(game.status).toBe("gameOver");

    expect(requestRematch(game, guest.id, deps).started).toBe(true);
    expect(game.status).toBe("placement");
    expect(game.winnerId).toBeUndefined();
    expect(game.currentPlayerId).toBeUndefined();

    for (const player of [host, guest]) {
      expect(player.isReady).toBe(false);
      expect(player.wantsRematch).toBe(false);
      expect(player.attacks).toHaveLength(0);
      expect(player.ships.every((ship) => ship.positions.length === 0)).toBe(true);
    }
  });

  it("rejects a rematch while the game is still running", () => {
    const { game, host, deps } = battleGame();

    expectGameError(() => requestRematch(game, host.id, deps), "INVALID_STATE");
  });
});

describe("hidden information (§19)", () => {
  it("never exposes un-hit enemy ship coordinates", () => {
    const { game, host, guest, deps } = battleGame();

    const view = toGameStateView(game, host.id);
    const serialized = JSON.stringify(view);

    // The guest's carrier occupies row 0, columns 0–4 — none of it is known yet.
    expect(view.opponent!.sunkShips).toHaveLength(0);
    expect(view.opponent!.fleetStatus.every((ship) => !ship.isSunk)).toBe(true);
    expect(serialized).not.toContain("sessionTokenHash");
    expect(serialized).not.toContain("processedActions");

    // Own ships are fully visible to their owner.
    expect(view.you.ships.every((ship) => ship.positions.length === ship.size)).toBe(true);

    // Sinking a ship reveals only that ship.
    attack(game, host.id, { row: 8, column: 0 }, deps);
    attack(game, guest.id, { row: 9, column: 9 }, deps);
    attack(game, host.id, { row: 8, column: 1 }, deps);

    const after = toGameStateView(game, host.id);
    expect(after.opponent!.sunkShips).toHaveLength(1);
    expect(after.opponent!.sunkShips[0]!.type).toBe("destroyer");
    expect(after.opponent!.sunkShips[0]!.positions).toEqual([
      { row: 8, column: 0 },
      { row: 8, column: 1 },
    ]);
  });

  it("gives each player their own attacks and their opponent's incoming fire", () => {
    const { game, host, guest, deps } = battleGame();

    attack(game, host.id, { row: 1, column: 1 }, deps);
    attack(game, guest.id, { row: 3, column: 3 }, deps);

    const hostView = toGameStateView(game, host.id);
    expect(hostView.you.attacks).toHaveLength(1);
    expect(hostView.you.attacks[0]!.coordinate).toEqual({ row: 1, column: 1 });
    expect(hostView.you.incomingAttacks).toHaveLength(1);
    expect(hostView.you.incomingAttacks[0]!.coordinate).toEqual({ row: 3, column: 3 });

    const guestView = toGameStateView(game, guest.id);
    expect(guestView.you.attacks[0]!.coordinate).toEqual({ row: 3, column: 3 });
    // Two shots have been fired, so the turn is back with the host.
    expect(hostView.isYourTurn).toBe(true);
    expect(guestView.isYourTurn).toBe(false);
  });
});
