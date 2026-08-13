import type {
  ClientToServerEvents,
  Coordinate,
  GameErrorPayload,
  GameStateView,
  PlacementUpdatePayload,
  ShipOrientation,
  ShipType,
} from "@battleship/shared";
import { create } from "zustand";

import {
  disconnectSocket,
  emitCommand,
  getSocket,
  newActionId,
} from "../services/socket";
import { clearSession, type StoredSession } from "../services/session";
import { stopSounds } from "../services/sound";
import { useSoundStore } from "./soundStore";

export type ConnectionState =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error";

export interface FlashMessage {
  id: number;
  text: string;
  tone: "hit" | "miss" | "sunk" | "info";
}

interface GameStore {
  session: StoredSession | null;
  state: GameStateView | null;
  connection: ConnectionState;
  /** Set when the room itself is unusable (bad code, expired, kicked). */
  fatalError: GameErrorPayload | null;
  /** Transient, dismissable problems such as "not your turn". */
  lastError: GameErrorPayload | null;
  flash: FlashMessage | null;
  /** The cell the player just fired at, shown as "Firing…" (§42). */
  pendingAttack: Coordinate | null;
  hasLeft: boolean;

  connect: (session: StoredSession) => void;
  teardown: () => void;
  dismissError: () => void;

  placeShip: (
    shipType: ShipType,
    start: Coordinate,
    orientation: ShipOrientation,
  ) => Promise<boolean>;
  removeShip: (shipType: ShipType) => Promise<boolean>;
  randomize: () => Promise<boolean>;
  resetFleet: () => Promise<boolean>;
  ready: () => Promise<boolean>;
  attack: (coordinate: Coordinate) => Promise<boolean>;
  rematch: () => Promise<boolean>;
  leave: () => Promise<void>;
}

let listenersAttached = false;
let flashTimer: ReturnType<typeof setTimeout> | undefined;
let errorTimer: ReturnType<typeof setTimeout> | undefined;
let flashCounter = 0;

export const useGameStore = create<GameStore>((set, get) => {
  function showFlash(text: string, tone: FlashMessage["tone"]): void {
    flashCounter += 1;
    set({ flash: { id: flashCounter, text, tone } });
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => set({ flash: null }), 2200);
  }

  function showError(error: GameErrorPayload): void {
    set({ lastError: error });
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => set({ lastError: null }), 4500);
  }

  /** Sends a command and surfaces a rejection. Returns true when accepted. */
  async function send<E extends keyof ClientToServerEvents>(
    event: E,
    payload: Parameters<ClientToServerEvents[E]>[0],
  ): Promise<boolean> {
    const response = await emitCommand(event, payload);
    if (!response.ok) {
      showError(response.error);
      return false;
    }
    return true;
  }

  function placementCommand(
    payload: Omit<PlacementUpdatePayload, "actionId">,
  ): Promise<boolean> {
    return send("placement:update", { actionId: newActionId(), ...payload });
  }

  return {
    session: null,
    state: null,
    connection: "idle",
    fatalError: null,
    lastError: null,
    flash: null,
    pendingAttack: null,
    hasLeft: false,

    connect: (session) => {
      const socket = getSocket();
      set({ session, connection: "connecting", fatalError: null, hasLeft: false });

      /**
       * Always re-reads the session from the store. The socket listeners below
       * are registered once for the tab's lifetime, so they must not close over
       * the session of whichever game happened to be open first.
       */
      const join = () => {
        const current = get().session;
        if (!current || get().hasLeft) return;

        void emitCommand("game:join", {
          roomCode: current.roomCode,
          playerToken: current.playerToken,
        }).then((response) => {
          // A newer connect() may have swapped rooms while this was in flight.
          if (get().session?.playerToken !== current.playerToken) return;

          if (response.ok) {
            set({ connection: "connected" });
            return;
          }
          // A bad token or a missing room cannot be retried into working.
          set({ connection: "error", fatalError: response.error });
          if (
            response.error.code === "INVALID_SESSION" ||
            response.error.code === "GAME_NOT_FOUND"
          ) {
            clearSession(current.roomCode);
          }
        });
      };

      if (!listenersAttached) {
        listenersAttached = true;

        socket.on("connect", () => {
          // Runs on first connect and on every reconnect (§26).
          join();
        });

        socket.on("disconnect", (reason) => {
          if (get().hasLeft) return;
          set({
            connection: reason === "io client disconnect" ? "idle" : "reconnecting",
          });
        });

        socket.io.on("reconnect_attempt", () => {
          if (!get().hasLeft) set({ connection: "reconnecting" });
        });

        socket.on("connect_error", () => {
          if (!get().hasLeft) set({ connection: "reconnecting" });
        });

        socket.on("game:state", (state) => {
          // Ignore anything addressed to a room this tab has already left.
          if (state.roomCode !== get().session?.roomCode) return;
          set({ state, pendingAttack: null });
        });

        socket.on("battle:result", (event) => {
          // Both sides hear every shot. Being shot at is information too, and
          // the banner below stays silent about the opponent's near misses.
          useSoundStore.getState().play(event.result);

          if (event.byYou) {
            set({ pendingAttack: null });
            if (event.result === "sunk") {
              showFlash(`${event.shipType?.toUpperCase() ?? "SHIP"} SUNK`, "sunk");
            } else {
              showFlash(event.result.toUpperCase(), event.result);
            }
          } else if (event.result === "sunk") {
            showFlash(`YOUR ${event.shipType?.toUpperCase() ?? "SHIP"} WAS SUNK`, "sunk");
          }
        });

        /**
         * The board itself is driven by `game:state`; this is subscribed to
         * purely for the fanfare. It fires once, at the moment the game ends, so
         * reconnecting to a finished room stays silent.
         */
        socket.on("game:finished", (event) => {
          useSoundStore.getState().play(event.youWon ? "victory" : "defeat");
        });

        socket.on("game:error", (error) => {
          showError(error);
          set({ pendingAttack: null });
        });
      }

      if (socket.connected) {
        join();
      } else {
        socket.connect();
      }
    },

    teardown: () => {
      clearTimeout(flashTimer);
      clearTimeout(errorTimer);
      // Leaving the room should not be soundtracked by the game you just left.
      stopSounds();
      set({
        state: null,
        session: null,
        connection: "idle",
        flash: null,
        lastError: null,
        pendingAttack: null,
      });
    },

    dismissError: () => set({ lastError: null }),

    placeShip: (shipType, start, orientation) =>
      placementCommand({ action: "place", shipType, start, orientation }),

    removeShip: (shipType) => placementCommand({ action: "remove", shipType }),

    randomize: () => placementCommand({ action: "randomize" }),

    resetFleet: () => placementCommand({ action: "reset" }),

    ready: () => send("placement:ready", { actionId: newActionId() }),

    attack: async (coordinate) => {
      if (get().pendingAttack) return false;
      set({ pendingAttack: coordinate });

      const accepted = await send("battle:attack", {
        actionId: newActionId(),
        coordinate,
      });
      if (!accepted) set({ pendingAttack: null });
      return accepted;
    },

    rematch: () => send("game:rematch", { actionId: newActionId() }),

    leave: async () => {
      const session = get().session;
      set({ hasLeft: true });
      await send("game:leave", {});
      if (session) clearSession(session.roomCode);
      disconnectSocket();
      get().teardown();
    },
  };
});
