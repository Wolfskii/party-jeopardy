// GENERATED from backend/src/shared/constants.ts - do not edit here (run npm run sync-types)
import type { Settings } from './types';

export const PLAYER_COLORS = ['#e63946', '#f4a261', '#e9c46a', '#2a9d8f', '#4cc9f0', '#4361ee', '#9b5de5', '#f15bb5', '#80ed99', '#ff7b00', '#00bbf9', '#b5838d'] as const;
export const PLAYER_AVATARS = ['🦊', '🐙', '🦄', '🐸', '🐼', '🦁', '🐵', '🐧', '🦉', '🐲', '🦖', '🐝'] as const;

/** Solo is allowed so you can try the game alone. */
export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 12;

export const DEFAULT_SETTINGS: Settings = {
  maxPlayers: 12,
  rounds: 1,
  buzzWindowMs: 8000,
  answerMs: 15000,
  answerMode: 'typed',
  boardId: 'sample'
};

export const TIMING = {
  /** Time before a clue is read: base + per character. Buzzers stay locked meanwhile. */
  readBaseMs: 1500,
  readPerCharMs: 45,
  readMaxMs: 8000,
  /** A buzz before the buzzers open locks you out this long. */
  earlyLockMs: 1000,
  pickMs: 60000,
  wagerMs: 25000,
  revealMs: 5000,
  finalWagerMs: 30000,
  finalAnswerMs: 45000,
  finalRevealMs: 25000
} as const;

export const DAILY_DOUBLES_PER_ROUND = [1, 2] as const;
export const MIN_WAGER = 5;
