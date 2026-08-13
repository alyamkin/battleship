import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, type Game } from "@battleship/shared";
import { randomInt } from "node:crypto";

/**
 * Persistence boundary. The MVP keeps games in memory (§49 puts persistence in
 * phase 6); a Prisma/PostgreSQL implementation can satisfy the same interface
 * without touching the application or domain layers.
 */
export interface GameRepository {
  save(game: Game): void;
  findById(gameId: string): Game | undefined;
  findByRoomCode(roomCode: string): Game | undefined;
  delete(gameId: string): void;
  list(): Game[];
  /** A room code that is not currently in use. */
  allocateRoomCode(): string;
}

export class InMemoryGameRepository implements GameRepository {
  private readonly byId = new Map<string, Game>();
  private readonly byRoomCode = new Map<string, string>();

  save(game: Game): void {
    this.byId.set(game.id, game);
    this.byRoomCode.set(game.roomCode, game.id);
  }

  findById(gameId: string): Game | undefined {
    return this.byId.get(gameId);
  }

  findByRoomCode(roomCode: string): Game | undefined {
    const gameId = this.byRoomCode.get(roomCode);
    return gameId ? this.byId.get(gameId) : undefined;
  }

  delete(gameId: string): void {
    const game = this.byId.get(gameId);
    if (!game) return;
    this.byId.delete(gameId);
    this.byRoomCode.delete(game.roomCode);
  }

  list(): Game[] {
    return [...this.byId.values()];
  }

  allocateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const code = this.randomCode();
      if (!this.byRoomCode.has(code)) return code;
    }
    throw new Error("Could not allocate a free room code.");
  }

  private randomCode(): string {
    let code = "";
    for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
      code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
    }
    return code;
  }
}
