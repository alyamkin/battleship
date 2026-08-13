import type { GameErrorPayload } from "@battleship/shared";

import type { ConnectionState, FlashMessage } from "../../store/gameStore";

const CONNECTION_TEXT: Record<ConnectionState, string> = {
  idle: "Offline",
  connecting: "Connecting…",
  connected: "Connected",
  reconnecting: "Reconnecting…",
  error: "Connection lost",
};

const CONNECTION_STYLE: Record<ConnectionState, string> = {
  idle: "bg-slate-500/15 text-slate-300 border-slate-400/30",
  connecting: "bg-sky-500/15 text-sky-200 border-sky-400/30",
  connected: "bg-emerald-500/15 text-emerald-200 border-emerald-400/30",
  reconnecting: "bg-amber-500/15 text-amber-200 border-amber-400/40",
  error: "bg-rose-500/15 text-rose-200 border-rose-400/40",
};

/** Connection state, spelled out rather than implied by colour (§43, §44). */
export function ConnectionBadge({ connection }: { connection: ConnectionState }) {
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${CONNECTION_STYLE[connection]}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full bg-current ${
          connection === "reconnecting" || connection === "connecting"
            ? "animate-pulse"
            : ""
        }`}
      />
      {CONNECTION_TEXT[connection]}
    </span>
  );
}

const FLASH_STYLE: Record<FlashMessage["tone"], string> = {
  hit: "bg-rose-500/90 text-white",
  sunk: "bg-rose-700/95 text-rose-50",
  miss: "bg-slate-600/90 text-slate-50",
  info: "bg-sky-500/90 text-sky-950",
};

/** Big transient HIT / MISS / SUNK feedback (§42). */
export function FlashBanner({ flash }: { flash: FlashMessage | null }) {
  if (!flash) return null;
  return (
    <div
      key={flash.id}
      className="pointer-events-none fixed inset-x-0 top-20 z-50 flex justify-center px-4"
    >
      <p
        role="status"
        className={`cell-mark rounded-xl px-5 py-2.5 text-lg font-black tracking-[0.2em] shadow-2xl ${FLASH_STYLE[flash.tone]}`}
      >
        {flash.text}
      </p>
    </div>
  );
}

interface ErrorToastProps {
  error: GameErrorPayload | null;
  onDismiss: () => void;
}

export function ErrorToast({ error, onDismiss }: ErrorToastProps) {
  if (!error) return null;
  return (
    <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div
        role="alert"
        className="flex items-center gap-3 rounded-xl border border-rose-400/40 bg-rose-950/95 px-4 py-3 text-sm text-rose-100 shadow-2xl"
      >
        <span>{error.message}</span>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-md px-2 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
