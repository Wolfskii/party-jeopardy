import path from 'path';
import { mulberry32, type PartyGame } from 'party-kit/server';
import { z } from 'zod';
import { Engine } from './game/Engine';
import { listBoards, loadBoard } from './game/boards';
import { DEFAULT_SETTINGS, MAX_PLAYERS } from './shared/constants';
import type { Settings } from './shared/types';

// Every game-specific client message is validated here. Joining, profiles and avatars come from party-kit.
const SettingsSchema = z.object({
  rounds: z.union([z.literal(1), z.literal(2)]).optional(),
  answerMode: z.enum(['typed', 'spoken']).optional(),
  boardId: z.string().regex(/^[a-z0-9_-]{1,40}$/i).optional(),
  maxPlayers: z.number().int().min(1).max(MAX_PLAYERS).optional()
});
const Empty = z.object({});

export interface JeopardyOptions {
  /** Folder with the boards. Defaults to the backend's own data folder. */
  dataDir?: string;
  seed?: number;
}

/** Party Jeopardy as a party-kit game: the party server runs it inside a party room, or alone (see app.ts). */
export function jeopardyGame(options: JeopardyOptions = {}): PartyGame<Settings, Engine> {
  const dataDir = options.dataDir ?? path.resolve(__dirname, '..', 'data');
  const random = options.seed !== undefined ? mulberry32(options.seed) : Math.random;
  return {
    id: 'party-jeopardy',
    defaultSettings: DEFAULT_SETTINGS,
    createEngine: (room, { notify, clock }) => new Engine(room, { clock, random, onChange: notify, loadBoard: (id) => loadBoard(dataDir, id) }),
    state: (engine) => engine.getState(),
    routes: (app) => { app.get('/api/boards', (_req, res) => res.json(listBoards(dataDir))); },
    register: ({ on }) => {
      on('update_settings', SettingsSchema, 'owner_or_host', (d, { engine }) => engine.updateSettings(d));
      on('start_game', Empty, 'owner_or_host', (_d, { engine }) => engine.start());
      on('advance', Empty, 'owner_or_host', (_d, { engine }) => engine.advance());
      on('play_again', Empty, 'owner_or_host', (_d, { engine }) => engine.playAgain());
      on('judge', z.object({ correct: z.boolean() }), 'owner_or_host', (d, { engine }) => engine.judge(d.correct));
      on('pick', z.object({ clueId: z.string().min(1).max(40) }), 'player', (d, { engine }, id) => engine.pick(id, d.clueId));
      on('answer', z.object({ text: z.string().max(200) }), 'player', (d, { engine }, id) => engine.answer(id, d.text));
      on('wager', z.object({ amount: z.number().finite().min(0).max(1_000_000_000) }), 'player', (d, { engine }, id) => engine.wager(id, d.amount));
      on('buzz', Empty, 'player', (_d, { engine }, id) => engine.buzz(id));
    }
  };
}
