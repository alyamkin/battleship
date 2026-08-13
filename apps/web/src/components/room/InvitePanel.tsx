import { useState } from "react";

interface InvitePanelProps {
  roomCode: string;
}

/** Shareable invite (§5.1). The link carries the room code only — never a token. */
export function InvitePanel({ roomCode }: InvitePanelProps) {
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const inviteUrl = `${window.location.origin}/game/${roomCode}`;

  async function copy(value: string, kind: "link" | "code") {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      // Clipboard access can be denied; the value is on screen to copy manually.
    }
  }

  return (
    <div className="panel p-4 sm:p-5">
      <h3 className="text-sm font-semibold tracking-wide text-sky-200 uppercase">
        Invite your opponent
      </h3>

      <p className="mt-3 text-xs text-slate-400">Room code</p>
      <p className="font-mono text-3xl font-bold tracking-[0.35em] text-sky-100">
        {roomCode}
      </p>

      <p className="mt-3 text-xs text-slate-400">Invite link</p>
      <p className="truncate font-mono text-sm text-slate-300" title={inviteUrl}>
        {inviteUrl}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void copy(inviteUrl, "link")}
        >
          {copied === "link" ? "Link copied" : "Copy link"}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => void copy(roomCode, "code")}
        >
          {copied === "code" ? "Code copied" : "Copy code"}
        </button>
      </div>
    </div>
  );
}
