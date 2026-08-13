# Online Battleship

Real-time two-player Battleship. Create a private room, share the link, place
your fleet, and play — no account needed.

Built to [`online-battleship-technical-requirements.md`](./online-battleship-technical-requirements.md).
Section references (§) throughout the code point back at that document.

## Quick start

```bash
npm install
npm run dev
```

- Client: http://localhost:5173
- Server: http://localhost:4000

**To play on one machine, open the invite link in a second browser tab.**
Sessions are stored per tab (see [Sessions](#sessions)), so two tabs are two
players.

## Playing across your network

The browser only ever talks to the address it loaded the page from: the client
requests `/api` and `/socket.io` on its own origin, and those are forwarded to
the game server. So there is nothing to configure per device — no IP addresses
baked into the client, and no cross-origin requests.

**Dev mode (two ports, hot reload):**

```bash
npm run dev
```

Vite prints a `Network:` line, e.g. `http://192.168.0.11:5173/`. Open that
address on a phone or another laptop on the same Wi-Fi. Requests to `/api` and
the WebSocket are proxied to the server automatically.

**Single port (serve the built client from the game server):**

```bash
npm run build
npm start
```

Then open `http://<your-lan-ip>:4000` from any device. The server serves the
built client with an SPA fallback, so `/game/K7F4Q2` works as a direct link.
Find your address with `ipconfig getifaddr en0` (macOS) or `hostname -I`
(Linux).

Notes:

- Both machines must be on the same network, and the host's firewall must allow
  the port. On macOS, the first run may prompt to accept incoming connections.
- The server listens on all interfaces by default. Set `HOST=127.0.0.1` to keep
  it loopback-only.
- If you deliberately point the client at a *different* origin — set
  `VITE_SERVER_URL` at build time — then requests do become cross-origin and you
  must also set `CORS_ORIGINS` on the server (`*` reflects any origin).
- This is plain HTTP, which is fine on a home network. Put it behind TLS before
  exposing it to the internet.

## Repository layout

A monorepo (npm workspaces), following §50:

```
battleship/
├── apps/
│   ├── web/            React + Vite client
│   └── server/         Express + Socket.IO authoritative server
└── packages/
    ├── game-engine/    Pure Battleship rules — no React, no sockets, no DB
    └── shared/         Domain types, wire protocol, error codes, validation
```

The dependency direction is one-way: `web` and `server` both depend on
`game-engine` and `shared`; the engine depends on nothing but `shared`. That is
the architectural rule from §51 — *the frontend displays the game, the server
controls the game, the engine defines the rules.*

## Architecture

```
React client ──HTTP──▶ room API      (create / join / summary)
      │
      └──WebSocket──▶ Socket.IO gateway
                            │
                            ▼
                     application layer      sessions, idempotency,
                            │               per-game command queue
                            ▼
                       game engine          placement, attacks, turns, victory
                            │
                            ▼
                     GameRepository         in-memory today, swappable
```

### Server-authoritative by construction

The client never reports an outcome — it asks, and the server decides (§18). A
browser only ever receives the payload built by `toGameStateView`, which
contains:

- the viewer's own ships in full,
- attacks the viewer has made, and attacks made against them,
- the opponent's fleet as `{ type, size, isSunk }` — no coordinates,
- the cells of enemy ships the viewer has *already sunk* (to sink one, they had
  to hit every cell, so nothing new is revealed).

Un-hit enemy ship positions are never serialized into a response, so they cannot
be recovered from devtools (§37.2). Integration tests assert this over a real
socket.

### Concurrency and idempotency

Commands for one game run through a single promise chain, so a burst of rapid
attacks is processed strictly in order (§38). Every mutating command carries a
client-generated `actionId`; a repeated id replays the stored result instead of
applying the move twice (§39).

### Sessions

Creating or joining a room returns a 32-byte random `playerToken`. The server
stores only its SHA-256 hash and compares in constant time (§37.3). The invite
link contains the room code only (§25).

The client keeps the token in **`sessionStorage`**, which is deliberately
per-tab: it survives a refresh — which is what reconnection needs (§26) — while
letting two tabs act as two players so the game is testable on one machine.

That is an MVP trade-off, and the requirements call it out (§25): a token in
`sessionStorage` is readable by JavaScript, so an XSS bug could steal it. For
production, move the token to a `Secure; HttpOnly; SameSite` cookie and read it
from the Socket.IO handshake headers instead. `apps/web/src/services/session.ts`
is the only file that would change on the client.

### Reconnection

Refresh, sleep, or drop Wi-Fi: the client reconnects, re-sends `game:join` with
the token it still holds, and the server re-attaches the *existing* player and
replies with the sanitized current state. A reconnect never creates a new
player. The opponent sees `disconnected` and cannot play the missing player's
turn (§27).

## Game rules

10×10 board, five ships (17 cells): carrier 5, battleship 4, cruiser 3,
submarine 3, destroyer 2. Turn passes on hit *and* miss.

Two options are configurable per room and enforced server-side:

| Rule | Default | Effect |
|---|---|---|
| `allowAdjacentShips` | `true` | Classic Battleship — ships may touch. Uncheck on the home screen for the sea-battle variant, where ships may not touch even diagonally. |
| `hitGrantsExtraTurn` | `false` | Classic default; the engine supports `true`. |

## Placement and accessibility

Ships are placed by clicking, never by dragging (§45): pick a ship, click the
board, press <kbd>R</kbd> or the button to rotate. Clicking a placed ship picks
it back up. Randomize, Reset, and Ready are always available.

- Boards are keyboard-navigable: each board is one tab stop with arrow-key
  movement between cells (roving tabindex).
- Every cell carries a screen-reader label such as
  `Enemy waters, D6, not attacked`.
- Hit/miss/sunk are shown with symbols (`✕`, `○`, `▮`) and words, never colour
  alone; fleet rosters spell out `SUNK` / `ACTIVE` (§44).
- Boards stack vertically on narrow screens; touch targets are ≥44px.

## Sound

Four effects, mapped to the four moments worth hearing (§49, Phase 7):

| Event | Sound |
| --- | --- |
| Shot into open water | Splash |
| Shot into a hull | Explosion |
| Ship sunk | Explosion, then the hull groaning under with bubbles |
| Game over | Major fanfare if you won, sad trombone if you lost |

There are no audio files in the repository. Everything is synthesised at runtime
from oscillators and white noise in `apps/web/src/services/sound.ts`, which keeps
the bundle small, avoids sample licensing, and means nothing has to be downloaded
before the first shell lands.

Sound is on by default and can be muted from the game header. The setting is
remembered in `localStorage`, and muting also cuts off whatever is mid-playback.
Both players hear every shot, including the ones fired at them. Browsers refuse
to start audio before a user gesture, so the audio context is created lazily on
the first effect — by which point the player has already clicked to place ships.

To audition the effects on their own:

```bash
npm run dev:web        # then open http://localhost:5173/sounds-preview.html
```

## Testing

```bash
npm test          # everything
npm run typecheck # all four workspaces
```

68 tests, covering the §46 checklist:

- **Engine unit tests** (37) — placement validity, overlap, out-of-bounds, both
  adjacency rules, horizontal/vertical, hit, miss, sunk, duplicate attack, wrong
  turn, game-over detection, no attacks after game over, rematch reset, and that
  a sanitized view leaks no hidden ship.
- **Server integration tests** (25) — a real HTTP + Socket.IO server on an
  ephemeral port: create → join → place → ready → battle → win, forged tokens,
  room full, out-of-turn attacks, duplicate `actionId`, reconnection, rematch,
  name sanitization, and hidden-information assertions on the actual wire
  payload.
- **Rate limiter and session token tests** (6).

Playwright end-to-end coverage (§46.3) is not included; the socket-level
integration tests cover the same flow below the browser.

## HTTP API

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/games` | Create a room, become Player 1 |
| `POST` | `/api/games/:roomCode/join` | Take the free seat |
| `GET` | `/api/games/:roomCode` | Public room summary (no ships, no tokens) |
| `GET` | `/api/health` | Liveness |

Errors return a stable code (§31) — `GAME_NOT_FOUND`, `ROOM_FULL`,
`INVALID_SESSION`, `NOT_YOUR_TURN`, `CELL_ALREADY_ATTACKED`, … — which the
client branches on instead of parsing messages.

## WebSocket events

Client → server: `game:join`, `placement:update`, `placement:ready`,
`battle:attack`, `game:rematch`, `game:leave` — each acknowledged with
`{ ok: true }` or `{ ok: false, error }`.

Server → client: `game:state`, `battle:result`, `battle:turn`,
`player:connected`, `player:disconnected`, `game:finished`, `game:error`.

`game:state` is rebuilt per socket, so each player receives only their own view.

## Configuration

Server (environment variables):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | HTTP/WebSocket port |
| `HOST` | `0.0.0.0` | Bind address; `127.0.0.1` refuses other machines |
| `SERVE_WEB` | `true` | Serve `apps/web/dist` when it has been built |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed origins, or `*` to reflect any. Unused for same-origin setups. |
| `GAME_TTL_MINUTES` | `120` | Idle rooms are swept after this |
| `RL_CREATE` / `RL_JOIN` | `20` / `40` per minute per IP | Room rate limits |
| `RL_SOCKET` | `120` per 10s per socket | Socket command rate limit |
| `LOG_LEVEL` | `info` | `debug` \| `info` \| `warn` \| `error` |

Client build: `VITE_SERVER_URL` — leave unset for same-origin (the default);
set it only when the server lives on another origin.
Dev only: `SERVER_ORIGIN` changes where Vite proxies to (default
`http://localhost:4000`).

## Deployment notes

- `npm run build && npm start` serves the client and the API from one origin,
  which needs no CORS or client configuration at all.
- To host the client separately (CDN, static host), set `VITE_SERVER_URL` at
  build time and `CORS_ORIGINS` on the server, and make sure the static host
  falls back to `index.html` so `/game/:roomCode` resolves.
- State is in memory, so the server is currently single-instance and games do
  not survive a restart. `GameRepository` (`apps/server/src/infra/`) is the seam
  for a Prisma/PostgreSQL implementation (§33–34); running multiple instances
  additionally needs the Redis Socket.IO adapter (§20).

## Not built (explicitly out of MVP scope, §48)

Accounts, chat, spectators, matchmaking, rankings, AI opponent, native apps.
