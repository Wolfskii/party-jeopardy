import { randomUUID } from 'crypto';
import { PLAYER_AVATARS, PLAYER_COLORS } from '../shared/constants';
import type { Settings } from '../shared/types';
import { Player } from './Player';

export class JoinError extends Error {}

export interface JoinRequest {
  socketId: string;
  name: string;
  playerId?: string;
  playerToken?: string;
}

export class Room {
  readonly hostToken = randomUUID();
  hostSocketId: string | null = null;
  hostConnected = false;
  readonly players: Player[] = [];
  ownerPlayerId: string | null = null;
  settings: Settings;

  constructor(
    readonly code: string,
    readonly presenter: boolean,
    settings: Settings
  ) {
    this.settings = { ...settings };
  }

  getPlayer(id: string): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  hasPlayer(id: string): boolean {
    return this.getPlayer(id) !== undefined;
  }

  findPlayerBySocket(socketId: string): Player | undefined {
    return this.players.find((p) => p.socketId === socketId);
  }

  connectedPlayers(): Player[] {
    return this.players.filter((p) => p.isConnected);
  }

  /**
   * Adds a player, or reconnects one. Rules (same as AdventurePhones):
   *  1. Matching playerId + playerToken -> reconnect that seat.
   *  2. Same name as a disconnected player -> take that seat over.
   *  3. Same name as a connected player -> refused.
   *  4. Otherwise a new player, if the room is not full.
   */
  join(req: JoinRequest): { player: Player; reconnected: boolean } {
    if (req.playerId && req.playerToken) {
      const existing = this.getPlayer(req.playerId);
      if (existing && existing.token === req.playerToken) {
        existing.reconnect(req.socketId);
        this.ensureOwner();
        return { player: existing, reconnected: true };
      }
    }

    const wanted = req.name.toLowerCase();
    const sameName = this.players.find((p) => p.name.toLowerCase() === wanted);
    if (sameName) {
      if (sameName.isConnected) throw new JoinError('That name is already taken in this room');
      sameName.reconnect(req.socketId);
      this.ensureOwner();
      return { player: sameName, reconnected: true };
    }

    if (this.players.length >= this.settings.maxPlayers) {
      throw new JoinError('This room is full');
    }

    const index = this.players.length;
    const player = new Player(
      req.socketId,
      req.name,
      PLAYER_COLORS[index % PLAYER_COLORS.length],
      PLAYER_AVATARS[index % PLAYER_AVATARS.length]
    );
    this.players.push(player);
    this.ensureOwner();
    return { player, reconnected: false };
  }

  remove(id: string): Player | undefined {
    const index = this.players.findIndex((p) => p.id === id);
    if (index < 0) return undefined;
    const [removed] = this.players.splice(index, 1);
    this.ensureOwner();
    return removed;
  }

  /** Keeps the owner on a connected player: the current owner if still connected, else the first connected player. */
  ensureOwner(): void {
    const current = this.ownerPlayerId ? this.getPlayer(this.ownerPlayerId) : undefined;
    if (current && current.isConnected) return;
    const next = this.players.find((p) => p.isConnected) ?? this.players[0];
    this.ownerPlayerId = next ? next.id : null;
  }
}
