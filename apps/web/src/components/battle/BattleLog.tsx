import type { PublicGameEvent } from "@battleship/shared";
import { useEffect, useRef } from "react";

interface BattleLogProps {
  entries: PublicGameEvent[];
  youId: string;
}

const TONE: Record<string, string> = {
  attack: "text-slate-300",
  ship_sunk: "text-rose-300",
  game_finished: "text-amber-300",
  battle_started: "text-sky-300",
  player_disconnected: "text-amber-300/80",
  player_reconnected: "text-emerald-300/80",
  player_left: "text-rose-300",
};

/** Reverse-chronological battle log (§41). */
export function BattleLog({ entries, youId }: BattleLogProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const recent = [...entries].reverse().slice(0, 60);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [entries.length]);

  return (
    <section className="panel flex min-h-0 flex-col p-4">
      <h3 className="mb-2 text-sm font-semibold tracking-wide text-sky-200 uppercase">
        Battle log
      </h3>
      <ol
        ref={listRef}
        aria-live="polite"
        aria-label="Battle log"
        className="flex max-h-56 flex-col gap-1 overflow-y-auto pr-1 text-sm lg:max-h-[22rem]"
      >
        {recent.length === 0 ? (
          <li className="text-slate-500">Nothing has happened yet.</li>
        ) : (
          recent.map((entry) => (
            <li
              key={entry.id}
              className={`${TONE[entry.type] ?? "text-slate-400"} ${
                entry.playerId === youId ? "font-medium" : ""
              }`}
            >
              {entry.message}
            </li>
          ))
        )}
      </ol>
    </section>
  );
}
