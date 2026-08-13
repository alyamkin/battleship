import {
  isGameError,
  isValidPlayerName,
  PLAYER_NAME_MAX_LENGTH,
  ROOM_CODE_LENGTH,
} from "@battleship/shared";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import * as api from "../services/api";
import {
  recallPlayerName,
  rememberPlayerName,
  saveSession,
} from "../services/session";

export function HomePage() {
  const navigate = useNavigate();
  const [name, setName] = useState(recallPlayerName);
  const [roomCode, setRoomCode] = useState("");
  const [allowAdjacentShips, setAllowAdjacentShips] = useState(true);
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const nameValid = isValidPlayerName(name);

  async function run(kind: "create" | "join", action: () => Promise<void>) {
    setError(null);
    setBusy(kind);
    try {
      rememberPlayerName(name.trim());
      await action();
    } catch (caught) {
      setError(
        isGameError(caught) ? caught.message : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  function handleCreate(event: FormEvent) {
    event.preventDefault();
    void run("create", async () => {
      const session = await api.createGame({
        playerName: name,
        rules: { allowAdjacentShips },
      });
      saveSession(session);
      navigate(`/game/${session.roomCode}`);
    });
  }

  function handleJoin(event: FormEvent) {
    event.preventDefault();
    void run("join", async () => {
      const session = await api.joinGame(roomCode.trim().toUpperCase(), {
        playerName: name,
      });
      saveSession(session);
      navigate(`/game/${session.roomCode}`);
    });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-center gap-8 px-4 py-10">
      <header className="text-center">
        <h1 className="text-4xl font-black tracking-[0.2em] text-sky-100 sm:text-5xl">
          BATTLESHIP
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Create a private room, share the link, sink the enemy fleet. No account
          needed.
        </p>
      </header>

      <div className="panel p-5 sm:p-7">
        <label htmlFor="player-name" className="text-sm font-medium text-slate-200">
          Your name
        </label>
        <input
          id="player-name"
          className="field mt-2"
          value={name}
          maxLength={PLAYER_NAME_MAX_LENGTH}
          autoComplete="nickname"
          placeholder="Andrey"
          onChange={(event) => setName(event.target.value)}
        />
        {name.length > 0 && !nameValid ? (
          <p className="mt-1.5 text-xs text-amber-300">
            Names need at least 2 visible characters.
          </p>
        ) : null}

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <form onSubmit={handleCreate} className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold tracking-wide text-sky-200 uppercase">
              Create a game
            </h2>
            <label className="flex items-start gap-2.5 text-sm text-slate-300">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-sky-500"
                checked={allowAdjacentShips}
                onChange={(event) => setAllowAdjacentShips(event.target.checked)}
              />
              <span>
                Ships may touch
                <span className="block text-xs text-slate-500">
                  Uncheck for the sea-battle variant, where ships cannot touch
                  even diagonally.
                </span>
              </span>
            </label>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!nameValid || busy !== null}
            >
              {busy === "create" ? "Creating…" : "Create Game"}
            </button>
          </form>

          <form
            onSubmit={handleJoin}
            className="flex flex-col gap-3 border-t border-slate-500/20 pt-6 md:border-t-0 md:border-l md:pt-0 md:pl-6"
          >
            <h2 className="text-sm font-semibold tracking-wide text-sky-200 uppercase">
              Join a game
            </h2>
            <label htmlFor="room-code" className="sr-only">
              Room code
            </label>
            <input
              id="room-code"
              className="field font-mono tracking-[0.3em] uppercase"
              value={roomCode}
              maxLength={ROOM_CODE_LENGTH}
              placeholder="K7F4Q2"
              autoCapitalize="characters"
              onChange={(event) => setRoomCode(event.target.value.toUpperCase())}
            />
            <button
              type="submit"
              className="btn btn-ghost"
              disabled={
                !nameValid || roomCode.trim().length !== ROOM_CODE_LENGTH || busy !== null
              }
            >
              {busy === "join" ? "Joining…" : "Join Game"}
            </button>
          </form>
        </div>

        {error ? (
          <p role="alert" className="mt-5 text-sm text-rose-300">
            {error}
          </p>
        ) : null}
      </div>

      <section className="panel p-5 text-sm text-slate-400 sm:p-6">
        <h2 className="mb-2 text-sm font-semibold tracking-wide text-sky-200 uppercase">
          How it works
        </h2>
        <ol className="flex list-decimal flex-col gap-1 pl-5">
          <li>Create a room and send the link or the 6-character code.</li>
          <li>
            Both players place five ships — carrier, battleship, cruiser,
            submarine and destroyer — on a 10×10 grid.
          </li>
          <li>
            Take turns firing at one cell of the enemy grid. The server decides
            every hit, miss and sinking.
          </li>
          <li>Sink all five enemy ships to win, then play a rematch.</li>
        </ol>
      </section>
    </main>
  );
}
