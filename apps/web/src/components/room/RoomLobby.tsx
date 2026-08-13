import type { GameStateView } from "@battleship/shared";

import { InvitePanel } from "./InvitePanel";

interface RoomLobbyProps {
  state: GameStateView;
}

/** Waiting room shown until a second player takes the free seat (§5.3). */
export function RoomLobby({ state }: RoomLobbyProps) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="panel flex flex-col justify-center p-6">
        <h2 className="text-lg font-semibold text-sky-100">Waiting for opponent…</h2>
        <p className="mt-1 text-sm text-slate-400">
          Send the code or link to a friend. The game starts as soon as they join.
        </p>

        <ul className="mt-5 flex flex-col gap-2">
          <li className="flex items-center justify-between rounded-lg border border-sky-400/25 bg-sky-500/10 px-3 py-2.5">
            <span className="font-medium text-slate-100">{state.you.name}</span>
            <span className="text-xs font-semibold tracking-wider text-emerald-300">
              CONNECTED
            </span>
          </li>
          <li className="flex items-center justify-between rounded-lg border border-dashed border-slate-500/40 px-3 py-2.5">
            <span className="text-slate-400">Open seat</span>
            <span className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-500">
              <span className="h-2 w-2 animate-pulse rounded-full bg-slate-500" />
              WAITING
            </span>
          </li>
        </ul>
      </section>

      <InvitePanel roomCode={state.roomCode} />
    </div>
  );
}
