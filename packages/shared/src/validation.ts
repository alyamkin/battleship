import {
  PLAYER_NAME_MAX_LENGTH,
  PLAYER_NAME_MIN_LENGTH,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  SHIP_TYPES,
} from "./constants";
import { GameError } from "./errors";
import type { Coordinate, ShipOrientation, ShipType } from "./types";

/** Control characters, which have no place in a display name. */
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
/** Characters that are meaningful in HTML or in a log line. */
const MARKUP_CHARS = /[<>&"'`\\]/g;

/**
 * Strip anything that could be interpreted as markup and normalise whitespace
 * (§4, §37.4). React escapes on render, but the name is also written to logs
 * and to the battle log, so it is cleaned once at the boundary instead.
 */
export function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(CONTROL_CHARS, " ")
    .replace(MARKUP_CHARS, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PLAYER_NAME_MAX_LENGTH)
    .trim();
}

/** Sanitizes and validates in one step; throws INVALID_NAME when unusable. */
export function parsePlayerName(raw: unknown): string {
  const name = sanitizePlayerName(raw);
  if (name.length < PLAYER_NAME_MIN_LENGTH) {
    throw new GameError(
      "INVALID_NAME",
      `Name must be at least ${PLAYER_NAME_MIN_LENGTH} characters.`,
    );
  }
  return name;
}

export function isValidPlayerName(raw: unknown): boolean {
  return sanitizePlayerName(raw).length >= PLAYER_NAME_MIN_LENGTH;
}

export function normalizeRoomCode(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toUpperCase() : "";
}

export function isValidRoomCode(raw: unknown): boolean {
  const code = normalizeRoomCode(raw);
  if (code.length !== ROOM_CODE_LENGTH) return false;
  return [...code].every((char) => ROOM_CODE_ALPHABET.includes(char));
}

export function parseRoomCode(raw: unknown): string {
  const code = normalizeRoomCode(raw);
  if (!isValidRoomCode(code)) {
    throw new GameError("GAME_NOT_FOUND", "That room code is not valid.");
  }
  return code;
}

export function isCoordinate(
  value: unknown,
  boardSize: number,
): value is Coordinate {
  if (typeof value !== "object" || value === null) return false;
  const { row, column } = value as Record<string, unknown>;
  return (
    Number.isInteger(row) &&
    Number.isInteger(column) &&
    (row as number) >= 0 &&
    (row as number) < boardSize &&
    (column as number) >= 0 &&
    (column as number) < boardSize
  );
}

export function parseCoordinate(value: unknown, boardSize: number): Coordinate {
  if (!isCoordinate(value, boardSize)) {
    throw new GameError(
      "INVALID_COORDINATE",
      "That coordinate is off the board.",
    );
  }
  return { row: value.row, column: value.column };
}

export function isShipType(value: unknown): value is ShipType {
  return typeof value === "string" && SHIP_TYPES.includes(value as ShipType);
}

export function isOrientation(value: unknown): value is ShipOrientation {
  return value === "horizontal" || value === "vertical";
}

/** Action ids are opaque, but bounded so a client cannot grow server memory. */
export function isValidActionId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 64;
}

export function parseActionId(value: unknown): string {
  if (!isValidActionId(value)) {
    throw new GameError("BAD_REQUEST", "Missing or malformed action id.");
  }
  return value;
}

/** Session tokens are base64url; reject anything else before hashing. */
export function isValidToken(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 16 &&
    value.length <= 128 &&
    /^[A-Za-z0-9_-]+$/.test(value)
  );
}
