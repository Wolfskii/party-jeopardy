// GENERATED from backend/src/shared/types.ts - do not edit here (run npm run sync-types)
// Shared between backend and frontend (copied by `npm run sync-types`). Pure types, no Node/browser APIs.

export type Phase =
  | 'lobby'
  | 'board'         // the player in control picks a clue
  | 'wager'         // Daily Double: the player in control sets a wager
  | 'clue'          // clue shown, buzzers still locked while it is read
  | 'buzz'          // buzzers open, the first valid buzz wins
  | 'answer'        // the buzzed player answers
  | 'reveal'        // correct answer shown, scores applied
  | 'final_wager'   // everyone with a positive score wagers in secret
  | 'final_answer'  // everyone answers in secret
  | 'final_reveal'  // wagers, answers and final scores
  | 'game_over';

export interface Clue {
  id: string;
  value: number;
  clue: string;
  answer: string;
  /** Extra accepted spellings for auto-judging. */
  accept?: string[];
}

export interface Category {
  id: string;
  title: string;
  clues: Clue[];
}

export interface Round {
  categories: Category[];
}

/** Board file format. Round 2 shows the same values doubled. */
export interface Board {
  id: string;
  title: string;
  lang: string;
  rounds: Round[];
  final: { category: string; clue: string; answer: string; accept?: string[] };
}

export interface Settings {
  maxPlayers: number;
  /** How many boards are played before the final. */
  rounds: 1 | 2;
  buzzWindowMs: number;
  answerMs: number;
  /** typed: phones type the answer and it is auto-judged. spoken: say it out loud, the owner judges. */
  answerMode: 'typed' | 'spoken';
  boardId: string;
}

export interface PublicPlayer {
  id: string;
  name: string;
  color: string;
  avatar: string;
  /** Uploaded photo URL (served by the backend), or null. */
  photo: string | null;
  score: number;
  isConnected: boolean;
  isOwner: boolean;
  isBot: boolean;
}

export interface BoardView {
  round: number;
  roundCount: number;
  categories: { id: string; title: string; clues: { id: string; value: number; used: boolean }[] }[];
}

export interface ClueView {
  id: string;
  category: string;
  value: number;
  dailyDouble: boolean;
  /** Null while a Daily Double wager is being made. */
  text: string | null;
}

export interface RevealView {
  answer: string;
  /** null = nobody buzzed in time. */
  correct: boolean | null;
  playerId: string | null;
  said: string | null;
  delta: number;
}

export interface FinalResult {
  playerId: string;
  wager: number;
  answer: string;
  correct: boolean;
  scoreAfter: number;
}

export interface FinalView {
  category: string;
  /** Shown from the answer step on. */
  clue: string | null;
  finalists: string[];
  wagered: string[];
  answered: string[];
  /** Only after everyone has answered. */
  results: FinalResult[] | null;
  correctAnswer: string | null;
}

export interface RoomState {
  code: string;
  phase: Phase;
  players: PublicPlayer[];
  settings: Settings;
  /** Server time, so clients can correct their clock for deadlines. */
  now: number;
  deadline: number | null;
  board: BoardView | null;
  controlPlayerId: string | null;
  clue: ClueView | null;
  buzzerId: string | null;
  /** Players who already got it wrong on this clue. */
  excludedIds: string[];
  lastWrong: { playerId: string; said: string | null; delta: number } | null;
  reveal: RevealView | null;
  /** Largest Daily Double wager the player in control may make. */
  wagerMax: number | null;
  final: FinalView | null;
}
