# Party Jeopardy design

## Core loop
1. **Lobby**: join by QR/code, owner picks board and settings, starts.
2. **Board**: 6 categories x 5 clues (values 200-1000, round 2 doubles). The player in control picks a clue on their phone; the TV highlights it.
3. **Clue**: shown and read aloud (narrator). Buzzers locked until reading ends, early buzz = short lockout.
4. **Buzz**: phones open, fastest valid buzz (server receive time) wins.
5. **Answer**: buzzed player types the answer (or says it aloud in spoken mode). Auto-judged by `isCorrect`; owner can override. Wrong = lose the value and everyone else can buzz again.
6. **Reveal**: answer shown, score changes, correct player takes control.
7. **Daily Double**: hidden on 1 clue in round 1, 2 in round 2. Only the player in control, wager up to their score (min round max).
8. **Final**: category shown, everyone wagers secretly, then answers secretly, reveal one by one lowest score first.

## Twists that make it a party game rather than a TV clone
- **Steal**: a wrong answer opens a 5 s steal window with a half-value reward.
- **Audience mode**: spectators on phones vote on the clue they want next.
- **Team mode** with shared buzzer.
- **Wager-only rounds** and **Hot Potato** category (passes around on wrong answers).
- **Own boards**: players write a category each in the lobby (Jackbox style), AI fills the clues.

## Phases and state
`lobby -> board -> clue -> buzz -> answer -> reveal -> board ... -> wager -> final -> game_over`
(types in `backend/src/shared/types.ts`). Implemented in `Engine.ts`.

## Milestones
1. Engine: board, clue, buzz, answer, reveal with fake-timer tests.
2. TV board UI (grid, clue card, scores) + phone buzzer.
3. Daily doubles + final round.
4. Sound, narrator, i18n (en/sv/pl/de like Millionaire).
5. Board generation script (`generate-boards.ts`, like questions:generate) + player-written categories.
6. Docker/deploy.

## Still to do
- Owner override of an auto-judged typed answer ("I was right!").
- Sound effects, music, nicer buzz animation, narrator via VoxWeaver instead of the browser voice.
- More boards, a board generator script, players writing their own categories.
- Steal window, audience voting, team mode (see "Twists").
- i18n (en/sv/pl/de) like Party Millionaire.
