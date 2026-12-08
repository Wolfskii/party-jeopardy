# Notes for contributors and AI agents

Same rules as Party Millionaire (see its AGENTS.md):

1. The server owns all game state. Clients render `room_state` / `you_state` only.
2. Never leak a clue's answer before the reveal (test this like Millionaire's socket test).
3. `backend/src/game/Engine.ts` has no socket code. Dependencies come in through `EngineDeps`.
4. Shared types live in `backend/src/shared/`. Run `npm run sync-types`. Never edit `frontend/src/shared/`.
5. Validate every socket payload with zod in `backend/src/party.ts`.
6. Timers go through `Scheduler`.
7. Buzz order is decided by **server receive time**, never a client timestamp. Add a small anti-spam lockout for early buzzes.
8. No AI attribution lines in commits or PRs. Short conventional commits.
9. Joining, rooms, profiles and reconnect come from `party-kit`. The game runs inside party-kit's party (`party-kit/lobby`): the server part is `jeopardyGame` (`backend/party.ts`), the screens `jeopardyUi` (`frontend/party.ts`). `npm run dev` here runs it alone.

Content: boards are JSON in `backend/data/boards/`. Run `npm run boards:validate` after editing.
Do not copy real Jeopardy! clues. Write original ones. Avoid official Jeopardy! branding, logo and fonts in the UI.
