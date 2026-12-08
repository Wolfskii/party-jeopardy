import { createPartyServer, GameError } from 'party-kit/server';
import { jeopardyGame } from './party';

export interface GameServerOptions {
  dataDir?: string;
  seed?: number;
  /** Multiplies every timer. Tests use a small number. */
  timeScale?: number;
}

/** Party Jeopardy on its own (development): a one-game party server. In a party, party-kit's lobby server runs `jeopardyGame`. */
export function createGameServer(options: GameServerOptions = {}) {
  return createPartyServer({ games: [jeopardyGame({ dataDir: options.dataDir, seed: options.seed })], timeScale: options.timeScale });
}

export { GameError };
