# Online Battleship — Technical Documentation & Requirements

## 1. Document Purpose

This document defines the product requirements, gameplay rules, technical architecture, data model, real-time communication model, security requirements, and implementation scope for an online multiplayer Battleship game.

The first release is intended to support private two-player online games through shareable room links or room codes, without requiring user registration.

---

# 2. Product Overview

## 2.1 Product Name

**Online Battleship**

## 2.2 Product Goal

Build a browser-based multiplayer Battleship game where two players can:

- Create a private game room
- Invite another player using a link or room code
- Join without creating an account
- Place ships privately
- Play Battleship in real time
- Reconnect after refreshing or temporarily losing connection
- Finish the game and start a rematch

## 2.3 Primary Platform

Initial release:

- Desktop browser
- Responsive web layout
- Mobile browser support should be considered during implementation

Possible future platforms:

- Native iOS
- Native Android
- Desktop application

## 2.4 Primary Game Mode

MVP game mode:

**Player vs Player — Private Online Room**

Future modes may include:

- Player vs Computer
- Public matchmaking
- Ranked matchmaking
- Friends system
- Spectator mode
- Tournaments

---

# 3. Core User Flow

The primary game flow is:

```text
Home
  ↓
Create Game
  ↓
Game Room Created
  ↓
Share Invite Link / Room Code
  ↓
Opponent Joins
  ↓
Ship Placement
  ↓
Both Players Ready
  ↓
Battle
  ↓
Game Over
  ↓
Rematch / Leave
```

A second player may also enter through:

```text
Home
  ↓
Join Game
  ↓
Enter Room Code
  ↓
Game Lobby
```

---

# 4. Functional Requirements

## 4.1 Home Screen

The home screen must provide:

- Create Game action
- Join Game action
- Player name input
- Optional rules/settings access
- Basic game instructions

Example:

```text
ONLINE BATTLESHIP

Your name
[ Andrey                ]

[ Create Game ]

Room code
[ K7F4Q2 ]

[ Join Game ]
```

### Requirements

- Player name is required.
- Player name should be validated.
- Recommended name length: 2–24 characters.
- HTML/script input must be escaped or sanitized.
- The game should not require an account for MVP.

---

# 5. Game Room

## 5.1 Create Room

When a player selects **Create Game**, the server creates a unique game room.

Example public room ID:

```text
K7F4Q2
```

Example invite URL:

```text
https://example.com/game/K7F4Q2
```

The creator becomes Player 1.

Initial room state:

```text
WAITING_FOR_PLAYER
```

## 5.2 Join Room

Player 2 can join using:

- Invite link
- Room code

A room may contain a maximum of:

```text
2 active players
```

Additional users must not be allowed to join as players.

## 5.3 Lobby

While waiting:

```text
Game K7F4Q2

Andrey
READY

Waiting for opponent...
```

After the second player joins:

```text
Andrey
Alex

[ Start Placement ]
```

The server may automatically advance the game to the placement phase when both players are connected.

---

# 6. Game States

The game must use an explicit state machine.

```text
CREATED
   ↓
WAITING_FOR_PLAYER
   ↓
PLACEMENT
   ↓
WAITING_FOR_READY
   ↓
BATTLE
   ↓
GAME_OVER
```

Recommended application values:

```ts
type GameStatus =
  | "waiting"
  | "placement"
  | "waitingForReady"
  | "battle"
  | "gameOver";
```

Invalid state transitions must be rejected by the server.

Example:

A player must not be able to attack while the game is in:

```text
PLACEMENT
```

---

# 7. Board Rules

## 7.1 Board Size

Each player has a:

```text
10 × 10
```

grid.

Columns:

```text
A B C D E F G H I J
```

Rows:

```text
1 2 3 4 5 6 7 8 9 10
```

Example coordinate:

```text
D6
```

Recommended internal representation:

```ts
interface Coordinate {
  row: number;
  column: number;
}
```

Valid values:

```text
row:    0–9
column: 0–9
```

---

# 8. Fleet

Each player receives five ships.

| Ship | Length |
|---|---:|
| Carrier | 5 |
| Battleship | 4 |
| Cruiser | 3 |
| Submarine | 3 |
| Destroyer | 2 |

Total occupied cells:

```text
17
```

Recommended type:

```ts
type ShipType =
  | "carrier"
  | "battleship"
  | "cruiser"
  | "submarine"
  | "destroyer";
```

---

# 9. Ship Placement Rules

Ships may be placed:

- Horizontally
- Vertically

Ships may not be placed:

- Diagonally
- Outside the board
- On top of another ship

## 9.1 Orientation

```ts
type ShipOrientation =
  | "horizontal"
  | "vertical";
```

## 9.2 Placement Validation

Before accepting placement, the server must verify:

1. The ship belongs to the player.
2. The ship has not already been placed.
3. All coordinates are inside the board.
4. The coordinates match the ship's required length.
5. Coordinates form one continuous horizontal or vertical line.
6. No occupied cells overlap another ship.
7. Optional adjacency rules are satisfied.

## 9.3 Adjacent Ships

Two common rules exist.

### Classic Battleship

Ships may touch.

### Sea Battle Variant

Ships may not touch horizontally, vertically, or diagonally.

This should be configurable.

```ts
interface GameRules {
  boardSize: number;
  allowAdjacentShips: boolean;
}
```

Recommended MVP default:

```text
allowAdjacentShips = true
```

---

# 10. Placement UX Requirements

During placement, users must be able to:

- Select a ship
- Move the ship
- Rotate the ship
- Place the ship
- Reposition a placed ship
- Remove a placed ship
- Reset placement
- Randomize fleet
- Confirm readiness

Suggested actions:

```text
Click ship → select
Click board → place
R → rotate

or

[ Rotate ]
[ Randomize ]
[ Reset ]
[ Ready ]
```

A player may only select **Ready** after all ships have valid placements.

After confirming Ready:

- Ship placement becomes locked.
- The player waits for the opponent.
- Battle starts once both players are ready.

---

# 11. Battle Rules

## 11.1 Turn-Based Gameplay

Only one player may attack at a time.

The server owns the authoritative:

```text
currentPlayerId
```

Typical sequence:

```text
Player A attacks
      ↓
Server validates
      ↓
Server calculates result
      ↓
Both clients receive result
      ↓
Turn changes
      ↓
Player B attacks
```

## 11.2 Selecting Starting Player

MVP recommendation:

Randomly select the first player after both players are ready.

The server must perform this selection.

---

# 12. Attack Rules

A player attacks one coordinate on the opponent's board.

Example:

```text
D6
```

The server must validate:

1. Game status is `battle`.
2. Player belongs to the game.
3. It is the player's turn.
4. Coordinate is within the board.
5. Coordinate has not already been attacked.
6. Game has not already ended.

An invalid attack must not consume the player's turn.

---

# 13. Attack Results

Possible attack results:

```ts
type AttackResult =
  | "miss"
  | "hit"
  | "sunk";
```

## 13.1 Miss

No ship occupies the selected coordinate.

```text
D6 → MISS
```

## 13.2 Hit

The coordinate contains part of a ship.

```text
D6 → HIT
```

## 13.3 Sunk

If every cell occupied by the ship has been hit:

```text
D6 → HIT
Battleship → SUNK
```

When a ship is sunk, both players may be informed of:

- Ship type
- Attack coordinate
- Sunk status

The defending player's other hidden ship coordinates must remain private.

---

# 14. Repeated Attacks

A player cannot attack a coordinate they previously attacked.

Example:

```text
Previous attack: D6

Attack D6 again
→ INVALID_MOVE
```

The UI should visually disable previously attacked coordinates.

The server must still validate this independently.

---

# 15. Turn Behavior

Recommended MVP behavior:

```text
Attack → Resolve → Switch Turn
```

The turn changes regardless of:

- Hit
- Miss
- Sunk

Optional future rule:

```ts
hitGrantsExtraTurn: boolean;
```

Classic Battleship default:

```text
false
```

---

# 16. Winning

After every successful hit, the server checks whether all defending ships are sunk.

Conceptually:

```ts
player.ships.every((ship) => ship.isSunk)
```

If true:

```text
GAME_OVER
```

The attacker becomes:

```text
winnerId
```

No additional attacks may be accepted.

---

# 17. Client Board Views

Each player effectively has two boards.

## 17.1 Fleet Board

Displays:

- Player's own ships
- Enemy hits
- Enemy misses
- Sunk ships

## 17.2 Target Board

Displays:

- Player's attacks
- Hits
- Misses
- Known sunk ships

It must not expose undiscovered enemy ships.

Example:

```text
YOUR FLEET                    ENEMY WATERS

  A B C D E F G H I J           A B C D E F G H I J

1 □ □ ■ ■ ■ □ □ □ □ □        1 □ □ □ ○ □ □ □ □ □ □
2 □ □ □ □ □ □ ■ □ □ □        2 □ □ X X □ □ □ □ □ □
3 □ □ □ □ □ □ ■ □ □ □        3 □ □ □ □ ○ □ □ □ □ □
```

---

# 18. Server-Authoritative Architecture

The game server must be authoritative.

Clients may request actions.

Clients must never decide game outcomes.

Correct:

```text
Client
  ↓
ATTACK D6
  ↓
Server validates
  ↓
Server determines HIT
  ↓
Server sends result
```

Incorrect:

```text
Client
  ↓
ATTACK D6 + HIT
```

The client must never tell the server whether an attack was successful.

---

# 19. Hidden Information Requirements

The server may store all ship positions.

A player client must only receive information it is authorized to know.

## 19.1 Player A May Receive

- Player A ship locations
- Player A incoming attack history
- Player A outgoing attack history
- Known enemy hit cells
- Known enemy sunk ships
- Current turn
- Opponent connection status
- Game status

## 19.2 Player A Must Not Receive

- Player B unhit ship locations
- Player B full internal board
- Internal server state
- Player B secret session token

The same rules apply in reverse to Player B.

---

# 20. Recommended Technology Stack

## Frontend

```text
Next.js
React
TypeScript
```

## Client State

```text
Zustand
```

Potential responsibilities:

- Current room UI state
- Current player information
- Connection state
- Selection state
- Placement interaction state
- Server-synchronized public game state

The client store should not become the source of truth for authoritative game rules.

## Styling

Possible choices:

```text
Tailwind CSS

or

CSS Modules
```

## Real-Time Communication

Recommended:

```text
Socket.IO
```

Alternative:

```text
Native WebSocket
```

Socket.IO is recommended for the first version because it simplifies:

- Reconnection
- Rooms
- Event handling
- Heartbeats
- Connection lifecycle

## Backend

```text
Node.js
TypeScript
```

Possible server framework:

```text
NestJS

or

Fastify

or

Express
```

For a structured project, NestJS is a strong option.

## Database

```text
PostgreSQL
```

## ORM

```text
Prisma
```

## Optional Infrastructure

Later:

```text
Redis
```

Possible Redis uses:

- Shared game state
- Presence
- Socket.IO adapter
- Matchmaking queues
- Multiple backend server instances

Redis is not required for the first small MVP if only one backend instance is used.

---

# 21. High-Level Architecture

```text
┌──────────────────────┐
│ Player A Browser     │
│ Next.js / React      │
└──────────┬───────────┘
           │
           │ HTTPS + WebSocket
           │
┌──────────▼───────────┐
│ Game Server          │
│                      │
│ Authentication       │
│ Room Management      │
│ Game Engine          │
│ Turn Validation      │
│ Reconnection         │
│ WebSocket Gateway    │
└──────────┬───────────┘
           │
           │ PostgreSQL
           ▼
┌──────────────────────┐
│ Database             │
│                      │
│ Games                │
│ Players              │
│ Moves                │
│ Results              │
└──────────────────────┘
           ▲
           │
           │ HTTPS + WebSocket
┌──────────┴───────────┐
│ Player B Browser     │
│ Next.js / React      │
└──────────────────────┘
```

---

# 22. Recommended Application Layers

The backend should separate responsibilities.

```text
Transport Layer
│
├── HTTP Controllers
└── WebSocket Gateway
        │
        ▼
Application Layer
│
├── CreateGame
├── JoinGame
├── PlaceShip
├── MarkReady
├── Attack
├── Rematch
└── Reconnect
        │
        ▼
Domain / Game Engine
│
├── Board
├── Ship
├── Player
├── Game
├── Placement Rules
├── Attack Rules
├── Turn Rules
└── Victory Rules
        │
        ▼
Persistence
│
├── Game Repository
├── Player Repository
└── Event Repository
```

The game engine should not depend directly on React, WebSocket, or database code.

---

# 23. Suggested Frontend Structure

Example:

```text
src/
├── app/
│   ├── page.tsx
│   ├── game/
│   │   └── [gameId]/
│   │       └── page.tsx
│   └── layout.tsx
│
├── components/
│   ├── board/
│   │   ├── Board.tsx
│   │   ├── Cell.tsx
│   │   └── Coordinates.tsx
│   │
│   ├── fleet/
│   │   ├── Fleet.tsx
│   │   ├── Ship.tsx
│   │   └── ShipStatus.tsx
│   │
│   ├── placement/
│   │   ├── PlacementBoard.tsx
│   │   └── PlacementControls.tsx
│   │
│   ├── battle/
│   │   ├── BattleBoard.tsx
│   │   ├── BattleStatus.tsx
│   │   └── TurnIndicator.tsx
│   │
│   └── room/
│       ├── RoomLobby.tsx
│       └── InvitePanel.tsx
│
├── store/
│   ├── gameStore.ts
│   └── uiStore.ts
│
├── services/
│   ├── api.ts
│   └── socket.ts
│
├── domain/
│   ├── game.ts
│   ├── ship.ts
│   ├── board.ts
│   └── coordinate.ts
│
└── types/
```

---

# 24. Core Domain Models

## 24.1 Coordinate

```ts
interface Coordinate {
  row: number;
  column: number;
}
```

## 24.2 Ship

```ts
interface Ship {
  id: string;

  type:
    | "carrier"
    | "battleship"
    | "cruiser"
    | "submarine"
    | "destroyer";

  size: number;

  orientation:
    | "horizontal"
    | "vertical";

  positions: Coordinate[];

  hits: Coordinate[];

  isSunk: boolean;
}
```

## 24.3 Attack

```ts
interface Attack {
  id: string;

  playerId: string;

  coordinate: Coordinate;

  result:
    | "miss"
    | "hit"
    | "sunk";

  shipId?: string;

  createdAt: Date;
}
```

## 24.4 Player

```ts
interface Player {
  id: string;

  name: string;

  seat:
    | "player1"
    | "player2";

  ships: Ship[];

  attacks: Attack[];

  isReady: boolean;

  connectionStatus:
    | "connected"
    | "disconnected";
}
```

## 24.5 Game

```ts
interface Game {
  id: string;

  roomCode: string;

  status:
    | "waiting"
    | "placement"
    | "waitingForReady"
    | "battle"
    | "gameOver";

  players: [
    Player | null,
    Player | null
  ];

  currentPlayerId?: string;

  winnerId?: string;

  rules: GameRules;

  createdAt: Date;

  startedAt?: Date;

  finishedAt?: Date;
}
```

## 24.6 Game Rules

```ts
interface GameRules {
  boardSize: 10;

  allowAdjacentShips: boolean;

  hitGrantsExtraTurn: boolean;

  fleet: {
    carrier: 5;
    battleship: 4;
    cruiser: 3;
    submarine: 3;
    destroyer: 2;
  };
}
```

---

# 25. Player Session

Because registration is not required, every player must receive a private session credential.

Example:

```text
gameId:
K7F4Q2

playerId:
pl_92ba8

playerToken:
secure-random-value
```

The public invite link must contain only the room identifier.

Example:

```text
/game/K7F4Q2
```

It must not contain the player's private token.

Recommended storage:

- Secure HTTP-only cookie
- Server-side session

Avoid storing sensitive authentication credentials directly in JavaScript-readable localStorage if practical.

---

# 26. Reconnection Requirements

A player should be able to recover from:

- Browser refresh
- Temporary Wi-Fi interruption
- Laptop sleep
- WebSocket disconnect

Flow:

```text
Connection lost
      ↓
Client reconnects
      ↓
Session token submitted
      ↓
Server verifies player
      ↓
Player rejoins game room
      ↓
Server sends sanitized current state
      ↓
Game continues
```

The server must not create a new player on ordinary reconnection.

---

# 27. Disconnection Behavior

When a player disconnects:

```text
Opponent disconnected
Waiting for reconnection...
```

Recommended MVP behavior:

- Keep game active for a configurable period.
- Allow disconnected player to return.
- Do not automatically reveal ships.
- Opponent cannot play the disconnected player's turn.

Possible later feature:

```text
forfeitAfterSeconds
```

Example:

```text
300 seconds
```

This should not be required for the first implementation unless desired.

---

# 28. HTTP API

HTTP endpoints are useful for room creation and initial state.

Example API:

## Create Game

```http
POST /api/games
```

Request:

```json
{
  "playerName": "Andrey"
}
```

Response:

```json
{
  "gameId": "game_uuid",
  "roomCode": "K7F4Q2",
  "playerId": "player_uuid",
  "status": "waiting"
}
```

## Join Game

```http
POST /api/games/:roomCode/join
```

Request:

```json
{
  "playerName": "Alex"
}
```

## Get Game

```http
GET /api/games/:roomCode
```

The returned state must be sanitized based on the requesting player.

---

# 29. WebSocket Events

Recommended event naming:

```text
game:join
game:state

player:connected
player:disconnected

placement:update
placement:ready

battle:attack
battle:result
battle:turn

game:finished
game:rematch
game:error
```

---

# 30. Attack Event

Client sends:

```ts
{
  type: "battle:attack",
  gameId: "game_uuid",
  coordinate: {
    row: 4,
    column: 7
  }
}
```

The server determines the result.

Server may respond:

```ts
{
  type: "battle:result",
  coordinate: {
    row: 4,
    column: 7
  },
  result: "hit"
}
```

If a ship is sunk:

```ts
{
  type: "battle:result",
  coordinate: {
    row: 4,
    column: 7
  },
  result: "sunk",
  shipType: "destroyer"
}
```

---

# 31. Error Events

Example error codes:

```ts
type GameErrorCode =
  | "GAME_NOT_FOUND"
  | "ROOM_FULL"
  | "INVALID_SESSION"
  | "INVALID_STATE"
  | "INVALID_PLACEMENT"
  | "NOT_YOUR_TURN"
  | "CELL_ALREADY_ATTACKED"
  | "INVALID_COORDINATE"
  | "PLAYER_NOT_READY"
  | "GAME_ALREADY_FINISHED";
```

Example response:

```json
{
  "type": "game:error",
  "code": "NOT_YOUR_TURN",
  "message": "It is not your turn."
}
```

The client should use error codes for logic rather than relying on message strings.

---

# 32. Game Engine

The game engine contains the core rules and should be framework-independent.

Suggested functions:

```ts
createGame()

joinGame()

placeShip()

removeShip()

validatePlacement()

randomizeFleet()

markPlayerReady()

startBattle()

attack()

checkHit()

checkSunk()

checkWinner()

nextTurn()

finishGame()
```

Example attack flow:

```text
attack(playerId, coordinate)
          ↓
Validate game state
          ↓
Validate player
          ↓
Validate turn
          ↓
Validate coordinate
          ↓
Check previous attacks
          ↓
Find enemy ship
        ↙     ↘
      none    ship
       ↓       ↓
      MISS    HIT
               ↓
          checkSunk()
               ↓
          checkWinner()
               ↓
          change turn
```

---

# 33. Database Requirements

Suggested entities:

```text
Game
Player
Ship
Attack
GameEvent
```

For MVP, game state may also be stored as a structured JSON snapshot if that simplifies development.

A relational design is preferable for long-term analytics and history.

---

# 34. Example Database Model

## Game

```text
id
room_code
status
current_player_id
winner_id
rules
created_at
started_at
finished_at
```

## Player

```text
id
game_id
name
seat
is_ready
session_token_hash
created_at
```

## Ship

```text
id
player_id
type
orientation
positions
hits
is_sunk
```

## Attack

```text
id
game_id
player_id
row
column
result
ship_id
created_at
```

---

# 35. Game Event Log

The server should optionally record important events.

Example:

```text
Game created

Andrey joined as Player 1

Alex joined as Player 2

Andrey ready

Alex ready

Battle started

Andrey attacked E7 → MISS

Alex attacked C3 → HIT

Andrey attacked B8 → HIT

Destroyer sunk

Alex lost all ships

Andrey won
```

Possible event model:

```ts
interface GameEvent {
  id: string;

  gameId: string;

  type:
    | "game_created"
    | "player_joined"
    | "player_ready"
    | "battle_started"
    | "attack"
    | "ship_sunk"
    | "player_disconnected"
    | "player_reconnected"
    | "game_finished";

  playerId?: string;

  data?: unknown;

  createdAt: Date;
}
```

This can later support:

- Replays
- Game history
- Statistics
- Debugging
- Moderation
- Analytics

---

# 36. Rematch

After a game finishes, players should be able to request a rematch.

Flow:

```text
GAME OVER
   ↓
Player A requests rematch
   ↓
Waiting for Player B
   ↓
Player B accepts
   ↓
New game state
   ↓
Placement
```

The new game should:

- Clear attacks
- Clear winner
- Clear placement
- Reset ready state
- Optionally randomize first player again

The same room code may be reused for the rematch.

---

# 37. Security Requirements

## 37.1 Server Authority

All important game decisions must happen on the server.

Never trust client-provided:

- Hit results
- Ship sunk status
- Winner
- Turn ownership
- Ship validity
- Opponent state

## 37.2 Hidden Fleet

Never serialize complete enemy ship coordinates into opponent responses.

Do not rely on CSS or frontend hiding.

If the browser receives the coordinates, a player can discover them using developer tools.

## 37.3 Session Tokens

Player tokens should be:

- Cryptographically random
- Difficult to guess
- Stored securely
- Hashed in the database when appropriate

## 37.4 Input Validation

Server must validate:

- Player names
- Game IDs
- Room codes
- Coordinates
- WebSocket payloads
- State transitions

## 37.5 Rate Limiting

Rate-limit:

- Room creation
- Join attempts
- WebSocket messages
- Attack requests

This protects against abuse and accidental event spam.

---

# 38. Concurrency Requirements

The server must prevent race conditions.

Example:

Player A rapidly sends:

```text
ATTACK D5
ATTACK D6
ATTACK D7
```

Only a valid single turn action should be processed.

Recommended approaches:

- Per-game action queue
- Transaction/locking
- Atomic game-state update
- Game version numbers

The server should process commands sequentially per game.

---

# 39. Idempotency

Real-time systems may occasionally retry or duplicate messages.

Commands should use unique IDs.

Example:

```ts
{
  actionId: "uuid",
  type: "battle:attack",
  coordinate: {
    row: 3,
    column: 5
  }
}
```

The server can reject or reuse the result for duplicate `actionId` values.

This prevents a duplicated network event from becoming two moves.

---

# 40. UI Screens Required for MVP

Recommended MVP screens:

1. Home
2. Create Game
3. Join Game
4. Waiting Lobby
5. Ship Placement
6. Waiting for Opponent Ready
7. Battle
8. Opponent Disconnected
9. Game Over
10. Rematch Waiting
11. Invalid / Expired Room
12. Connection Error

Some may be states of the same route rather than separate pages.

---

# 41. Battle Screen Requirements

The battle screen should contain:

```text
Header
├── Room code
├── Opponent name
├── Connection status
└── Current turn

Main
├── Your Fleet Board
└── Enemy Target Board

Side / Bottom Panel
├── Your fleet status
├── Enemy fleet status
├── Battle log
└── Leave game
```

Example:

```text
┌─────────────────────────────────────────────────────────────┐
│ BATTLESHIP         Room K7F4Q2        Your Turn             │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│       YOUR FLEET                  ENEMY WATERS               │
│                                                             │
│      10 × 10 board                10 × 10 board              │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│ Enemy Fleet                                                 │
│ Carrier       Active                                        │
│ Battleship    Active                                        │
│ Cruiser       SUNK                                          │
│ Submarine     Active                                        │
│ Destroyer     SUNK                                          │
├─────────────────────────────────────────────────────────────┤
│ Battle Log                                                  │
│ You attacked C2 → HIT                                       │
│ Alex attacked F7 → MISS                                     │
└─────────────────────────────────────────────────────────────┘
```

---

# 42. UX Feedback Requirements

Actions should provide immediate feedback.

Examples:

### Player attacks

```text
C5
```

UI temporarily shows:

```text
Firing...
```

Then:

```text
MISS
```

or:

```text
HIT
```

or:

```text
DESTROYER SUNK
```

### Waiting on opponent

```text
Opponent's turn
```

The enemy board should not allow attack interactions.

---

# 43. Connection Status

The UI should distinguish:

```text
Connected

Reconnecting...

Opponent disconnected

Connection lost
```

Avoid treating a temporary socket interruption as a game loss.

---

# 44. Accessibility Requirements

Minimum requirements:

- Board cells must be keyboard accessible.
- Hit/miss information must not rely only on color.
- Controls should have visible focus states.
- Screen-reader labels should describe cells.
- Text contrast should meet WCAG AA where practical.
- Touch targets should be sufficiently large on mobile.

Example accessible cell label:

```text
Enemy board, D6, not attacked
```

After attack:

```text
Enemy board, D6, hit
```

---

# 45. Responsive Requirements

Desktop-first implementation is acceptable.

However:

- Boards must remain usable on tablets.
- Mobile may stack boards vertically.
- Coordinate labels must remain readable.
- Ship placement must support touch interaction.
- Drag-and-drop must not be the only placement mechanism.

---

# 46. Testing Requirements

## 46.1 Unit Tests

The game engine should have strong unit coverage.

Test:

- Valid ship placement
- Invalid overlapping placement
- Out-of-bounds placement
- Horizontal placement
- Vertical placement
- Hit
- Miss
- Sunk
- Duplicate attack
- Wrong turn
- Game-over detection
- No attacks after game over

## 46.2 Integration Tests

Test:

```text
Create room
↓
Join room
↓
Place fleets
↓
Ready
↓
Start game
↓
Perform attacks
↓
Finish game
```

Also test:

- Reconnection
- Invalid player token
- Player attempts to act out of turn
- Room full
- Duplicate WebSocket messages

## 46.3 End-to-End Tests

Recommended tool:

```text
Playwright
```

Simulate two browser sessions.

Example test:

```text
Browser A creates game

Browser B opens invite

Both place ships

Both ready

A attacks

B receives result

Turn switches

Continue until game over
```

---

# 47. Logging and Observability

Server logs should include:

- Game creation
- Join failures
- Socket connection/disconnection
- Invalid actions
- Server errors
- Game completion

Logs must not expose:

- Raw session tokens
- Sensitive cookies
- Private internal secrets

Useful metrics later:

- Games created
- Games started
- Games completed
- Disconnect rate
- Average game duration
- Rematch rate

---

# 48. MVP Requirements

The first release should include only the functionality needed to complete an online game.

## Required

- Player nickname
- Create private room
- Shareable room URL
- Join room
- Two-player limit
- 10 × 10 board
- Five standard ships
- Manual ship placement
- Random ship placement
- Placement validation
- Ready state
- Real-time battle
- Hit
- Miss
- Sunk
- Turn management
- Win detection
- Player reconnection
- Game-over screen
- Rematch
- Leave game

## Not Required for MVP

- User accounts
- Friends
- Rankings
- Public matchmaking
- Chat
- Spectators
- Achievements
- AI opponent
- Tournaments
- Push notifications
- Native mobile app
- Detailed profiles
- Game economy

These should be implemented only after the core multiplayer experience is stable.

---

# 49. Recommended Development Order

## Phase 1 — Pure Game Engine

Implement:

```text
Board
Ship
Placement
Attack
Hit
Miss
Sunk
Turn
Winner
```

No React and no WebSocket logic should be required to test the engine.

## Phase 2 — Local UI

Build:

```text
Board rendering
Ship placement
Attack rendering
Game status
```

Use two local players temporarily.

## Phase 3 — Room Backend

Implement:

```text
Create game
Join game
Player sessions
Game persistence
```

## Phase 4 — Real-Time Multiplayer

Add:

```text
Socket connection
Room events
Placement synchronization
Battle events
Turn synchronization
```

## Phase 5 — Reconnection

Implement:

```text
Session restore
Socket reconnect
State resynchronization
Opponent connection state
```

## Phase 6 — Persistence

Store:

```text
Games
Players
Moves
Results
```

## Phase 7 — Polish

Add:

```text
Animations
Sound
Responsive behavior
Better onboarding
Accessibility
Battle log
Rematch UX
```

---

# 50. Suggested Repository Structure

A monorepo is a good fit.

Example:

```text
battleship/
│
├── apps/
│   ├── web/
│   │   └── Next.js
│   │
│   └── server/
│       └── Node.js / NestJS
│
├── packages/
│   ├── game-engine/
│   │
│   ├── shared-types/
│   │
│   └── validation/
│
├── prisma/
│   └── schema.prisma
│
└── package.json
```

Shared packages prevent game rules and event types from being duplicated.

---

# 51. Architectural Principle

The most important architectural rule is:

```text
The frontend displays the game.

The server controls the game.

The game engine defines the rules.
```

In practical terms:

```text
React
  ↓
User intent
  ↓
Socket/API
  ↓
Server
  ↓
Game Engine
  ↓
Validated new state
  ↓
Socket
  ↓
React
```

This architecture makes it significantly easier to add:

- Mobile applications
- AI
- Public matchmaking
- Game replays
- Rankings
- Spectators
- Multiple server instances

without rewriting the core Battleship rules.

---

# 52. Definition of Done — MVP

The MVP is complete when:

1. Player A can create a game.
2. Player A receives a shareable invite.
3. Player B can join.
4. Both players can independently place valid fleets.
5. Each player can confirm readiness.
6. The server starts a battle.
7. Only the current player can attack.
8. Hits and misses are calculated by the server.
9. Hidden enemy ships cannot be discovered through client state.
10. Turns synchronize between both browsers.
11. Sunk ships are detected correctly.
12. A winner is detected when all enemy ships are sunk.
13. The game stops accepting attacks after game over.
14. A browser refresh allows the same player to reconnect.
15. Both players can start a rematch.
16. Core game-engine behavior is covered by automated tests.
