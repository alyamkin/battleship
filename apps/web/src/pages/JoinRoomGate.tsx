import {
  isGameError,
  isValidPlayerName,
  PLAYER_NAME_MAX_LENGTH,
  type RoomSummaryResponse,
} from "@battleship/shared";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import * as api from "../services/api";
import {
  recallPlayerName,
  rememberPlayerName,
  saveSession,
  type StoredSession,
} from "../services/session";

interface JoinRoomGateProps {
  roomCode: string;
  onJoined: (session: StoredSession) => void;
}

/**
 * Shown when this tab opens an invite link without a session yet: the visitor
 * picks a name and takes the free seat.
 */
export function JoinRoomGate({ roomCode, onJoined }: JoinRoomGateProps) {
  const [summary, setSummary] = useState<RoomSummaryResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState(recallPlayerName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getRoomSummary(roomCode)
      .then((result) => {
        if (active) setSummary(result);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setLoadError(
          isGameError(caught) ? caught.message : "Could not load that room.",
        );
      });
    return () => {
      active = false;
    };
  }, [roomCode]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    rememberPlayerName(name.trim());

    api
      .joinGame(roomCode, { playerName: name })
      .then((session) => onJoined(saveSession(session)))
      .catch((caught: unknown) => {
        setError(isGameError(caught) ? caught.message : "Could not join that room.");
      })
      .finally(() => setBusy(false));
  }

  if (loadError) {
    return (
      <CenteredCard title="Room unavailable">
        <p className="text-sm text-slate-400">{loadError}</p>
        <HomeLink />
      </CenteredCard>
    );
  }

  if (!summary) {
    return (
      <CenteredCard title="Loading room…">
        <p className="text-sm text-slate-400">Checking room {roomCode}.</p>
      </CenteredCard>
    );
  }

  if (!summary.canJoin) {
    return (
      <CenteredCard title="This room is not open">
        <p className="text-sm text-slate-400">
          {summary.playerCount >= 2
            ? "Room " + roomCode + " already has two players."
            : "That game has already started."}
        </p>
        <HomeLink />
      </CenteredCard>
    );
  }

  return (
    <CenteredCard title={`Join room ${roomCode}`}>
      <p className="text-sm text-slate-400">
        {summary.players[0]?.name
          ? `${summary.players[0].name} is waiting for an opponent.`
          : "Take the open seat."}
      </p>
      <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3 text-left">
        <label htmlFor="join-name" className="text-sm font-medium text-slate-200">
          Your name
        </label>
        <input
          id="join-name"
          className="field"
          value={name}
          maxLength={PLAYER_NAME_MAX_LENGTH}
          placeholder="Alex"
          autoComplete="nickname"
          onChange={(event) => setName(event.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!isValidPlayerName(name) || busy}
        >
          {busy ? "Joining…" : "Join game"}
        </button>
        {error ? (
          <p role="alert" className="text-sm text-rose-300">
            {error}
          </p>
        ) : null}
      </form>
    </CenteredCard>
  );
}

export function CenteredCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="panel p-6 text-center">
        <h1 className="text-xl font-semibold text-sky-100">{title}</h1>
        <div className="mt-2">{children}</div>
      </div>
    </main>
  );
}

export function HomeLink() {
  return (
    <Link to="/" className="btn btn-ghost mt-5">
      Back to home
    </Link>
  );
}
