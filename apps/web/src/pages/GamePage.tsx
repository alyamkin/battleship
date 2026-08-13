import { isValidRoomCode } from "@battleship/shared";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { BattlePanel } from "../components/battle/BattlePanel";
import { GameOverPanel } from "../components/game/GameOverPanel";
import { PlacementPanel } from "../components/placement/PlacementPanel";
import { RoomLobby } from "../components/room/RoomLobby";
import { SoundToggle } from "../components/ui/SoundToggle";
import {
  ConnectionBadge,
  ErrorToast,
  FlashBanner,
} from "../components/ui/StatusBanners";
import { loadSession, type StoredSession } from "../services/session";
import { useGameStore } from "../store/gameStore";
import { useUiStore } from "../store/uiStore";
import { CenteredCard, HomeLink, JoinRoomGate } from "./JoinRoomGate";

export function GamePage() {
  const params = useParams<{ roomCode: string }>();
  const navigate = useNavigate();
  const roomCode = (params.roomCode ?? "").toUpperCase();

  const [session, setSession] = useState<StoredSession | null>(() =>
    isValidRoomCode(roomCode) ? loadSession(roomCode) : null,
  );

  const state = useGameStore((store) => store.state);
  const connection = useGameStore((store) => store.connection);
  const fatalError = useGameStore((store) => store.fatalError);
  const lastError = useGameStore((store) => store.lastError);
  const flash = useGameStore((store) => store.flash);
  const connect = useGameStore((store) => store.connect);
  const teardown = useGameStore((store) => store.teardown);
  const dismissError = useGameStore((store) => store.dismissError);
  const leave = useGameStore((store) => store.leave);

  // Opening the socket also re-joins after a refresh — the token is all the
  // server needs to recognise the same player (§26).
  useEffect(() => {
    if (!session) return;
    connect(session);
    return () => {
      teardown();
      useUiStore.getState().resetInteraction();
    };
  }, [session, connect, teardown]);

  // Placement selections must not leak across a rematch.
  const status = state?.status;
  useEffect(() => {
    useUiStore.getState().resetInteraction();
  }, [status]);

  const opponentAway = useMemo(
    () => state?.opponent?.connectionStatus === "disconnected",
    [state],
  );

  if (!isValidRoomCode(roomCode)) {
    return (
      <CenteredCard title="Invalid room code">
        <p className="text-sm text-slate-400">
          Room codes are {6} characters long. Check the invite link.
        </p>
        <HomeLink />
      </CenteredCard>
    );
  }

  if (!session) {
    return <JoinRoomGate roomCode={roomCode} onJoined={setSession} />;
  }

  if (fatalError) {
    return (
      <CenteredCard title="Cannot open this game">
        <p className="text-sm text-slate-400">{fatalError.message}</p>
        <HomeLink />
      </CenteredCard>
    );
  }

  if (!state) {
    return (
      <CenteredCard title="Joining room…">
        <p className="text-sm text-slate-400">
          {connection === "reconnecting"
            ? "Reconnecting to the game server…"
            : `Connecting to room ${roomCode}.`}
        </p>
      </CenteredCard>
    );
  }

  const turnLabel = (() => {
    if (state.status === "gameOver") return "Game over";
    if (state.status !== "battle") return "Preparing";
    return state.isYourTurn ? "Your turn" : `${state.opponent?.name ?? "Opponent"}'s turn`;
  })();

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-5 px-3 py-5 sm:px-5">
      <FlashBanner flash={flash} />
      <ErrorToast error={lastError} onDismiss={dismissError} />

      <header className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-baseline gap-3">
          <Link
            to="/"
            className="text-lg font-black tracking-[0.18em] text-sky-100 hover:text-sky-300"
          >
            BATTLESHIP
          </Link>
          <span className="font-mono text-sm tracking-[0.2em] text-slate-400">
            {state.roomCode}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`rounded-full border px-3 py-1 text-xs font-bold tracking-wider ${
              state.status === "battle" && state.isYourTurn
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                : "border-slate-400/25 bg-slate-500/10 text-slate-300"
            }`}
          >
            {turnLabel.toUpperCase()}
          </span>
          <ConnectionBadge connection={connection} />
          <SoundToggle />
          <button
            type="button"
            className="btn btn-danger px-3 py-1.5 text-xs"
            onClick={() => {
              void leave().then(() => navigate("/"));
            }}
          >
            Leave
          </button>
        </div>
      </header>

      {opponentAway ? (
        <p
          role="status"
          className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200"
        >
          {state.opponent?.name} disconnected — waiting for them to reconnect. Their
          turn cannot be played for them.
        </p>
      ) : null}

      {state.status === "waiting" ? <RoomLobby state={state} /> : null}

      {state.status === "placement" || state.status === "waitingForReady" ? (
        <PlacementPanel state={state} />
      ) : null}

      {state.status === "gameOver" ? <GameOverPanel state={state} /> : null}

      {state.status === "battle" || state.status === "gameOver" ? (
        <BattlePanel state={state} />
      ) : null}
    </div>
  );
}
