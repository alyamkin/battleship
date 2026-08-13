import type { GameStateView } from "@battleship/shared";

import { useGameStore } from "../../store/gameStore";

interface GameOverPanelProps {
  state: GameStateView;
}

/** Result + rematch handshake (§36). */
export function GameOverPanel({ state }: GameOverPanelProps) {
  const rematch = useGameStore((store) => store.rematch);
  const youWon = state.winnerId === state.you.id;
  const opponent = state.opponent;
  const waitingForOpponent = state.you.wantsRematch && !opponent?.wantsRematch;

  return (
    <section className="panel p-5 text-center">
      <p
        className={`text-3xl font-black tracking-wide ${
          youWon ? "text-emerald-300" : "text-rose-300"
        }`}
      >
        {youWon ? "Victory" : "Defeat"}
      </p>
      <p className="mt-1 text-sm text-slate-400">
        {youWon
          ? `You sank ${opponent?.name ?? "your opponent"}'s entire fleet.`
          : `${opponent?.name ?? "Your opponent"} sank your entire fleet.`}
      </p>

      {opponent ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void rematch()}
            disabled={state.you.wantsRematch}
          >
            {waitingForOpponent ? "Waiting for opponent…" : "Rematch"}
          </button>
          {opponent.wantsRematch && !state.you.wantsRematch ? (
            <p className="text-sm text-amber-200">
              {opponent.name} wants a rematch.
            </p>
          ) : null}
        </div>
      ) : (
        <p className="mt-5 text-sm text-slate-400">
          Your opponent left the room — no rematch is possible.
        </p>
      )}
    </section>
  );
}
