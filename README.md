# Party Jeopardy

A Jackbox-style, Jeopardy-like quiz game. Phones are the buzzers and keyboards; a TV or laptop shows the board.
Built on the same stack as Party Millionaire and AdventurePhones (Node, Express, Socket.IO, React, Vite).

Status: **playable.** 1 or more players (solo is allowed so you can try it).

## How a game goes
1. **Lobby**: phones join with the QR code. The first player (👑 owner) picks 1 or 2 rounds, typed or spoken answers, and starts.
2. **Board**: 6 categories x 5 clues. The player in control picks a clue on their phone (auto-pick after 60 s so nobody stalls the game). Round 2 doubles every value.
3. **Clue**: shown and read aloud by the TV's browser voice. Buzzers are locked until the reading is done. Buzzing early locks you out for 1 s.
4. **Buzz**: the first buzz the server receives wins. Answer typed on the phone (auto-judged: case, accents and "what is" are ignored) or spoken (the owner taps right/wrong). Right = win the value and take control. Wrong = lose it and everyone else can buzz again. Nobody buzzes in 8 s = clue expires.
5. **Daily Double**: hidden on 1 clue in round 1 and 2 in round 2. The picker wagers (5 up to their score, or the round's top value if higher) and answers alone.
6. **Final**: players with positive scores wager in secret, then answer in secret. All is revealed at once, then the podium.

## Boards
JSON in `backend/data/boards/` (format in `backend/src/shared/types.ts`, `Board`). `sample.json` has 2 rounds x 6 categories x 5 clues plus a final, all original. `npm run boards:validate` checks them. Owner-written boards and AI generation are next, see [docs/DESIGN.md](docs/DESIGN.md).

## Run it

```bash
npm install
npm run dev     # backend :3000, game :5173
npm test
```

Open `http://<LAN-IP>:5173` on the TV, phones scan the QR code.

## Tech reused from the sibling games

| From | What |
|---|---|
| Party Millionaire | server-owned `Engine` with no socket code, `Scheduler` (freeze/thaw timers), `Room` with token reconnect and owner, zod-validated socket payloads, `sync-types` shared types, JSON content banks + validator, i18n, synthesized sound, VoxWeaver narrator |
| AdventurePhones | big-screen stage + phone controller split, QR join, idle handling, content generation scripts, Docker/nginx deploy |
