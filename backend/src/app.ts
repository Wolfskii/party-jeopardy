import cors from 'cors';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { DEFAULT_SETTINGS, MAX_PLAYERS } from './shared/constants';
import { Engine, GameError } from './game/Engine';
import { JoinError, Room } from './game/Room';
import { listBoards, loadBoard } from './game/boards';
import { generateRoomCode } from './util/roomCode';
import { mulberry32 } from './util/rng';
import { sanitizeName } from './util/sanitize';

export interface GameServerOptions {
  dataDir?: string;
  seed?: number;
  /** Multiplies every timer. Tests use a small number. */
  timeScale?: number;
}

interface RoomEntry { room: Room; engine: Engine; lastActive: number }

// Every client message is validated here.
const CodeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/);
const IdSchema = z.string().min(1).max(64);
const Schemas = {
  rejoin_host: z.object({ roomCode: CodeSchema, hostToken: IdSchema }),
  join_game: z.object({ roomCode: CodeSchema, playerName: z.string().max(40), playerId: IdSchema.optional(), playerToken: IdSchema.optional() }),
  update_settings: z.object({
    rounds: z.union([z.literal(1), z.literal(2)]).optional(),
    answerMode: z.enum(['typed', 'spoken']).optional(),
    boardId: z.string().regex(/^[a-z0-9_-]{1,40}$/i).optional(),
    maxPlayers: z.number().int().min(1).max(MAX_PLAYERS).optional()
  }),
  pick: z.object({ clueId: z.string().min(1).max(40) }),
  answer: z.object({ text: z.string().max(200) }),
  judge: z.object({ correct: z.boolean() }),
  wager: z.object({ amount: z.number().finite().min(0).max(1_000_000_000) }),
  none: z.object({})
};
type Role = 'owner' | 'owner_or_host' | 'player';

export function createGameServer(options: GameServerOptions = {}) {
  const dataDir = options.dataDir ?? path.resolve(__dirname, '..', 'data');
  const random = options.seed !== undefined ? mulberry32(options.seed) : Math.random;
  const timeScale = options.timeScale ?? 1;

  const app = express();
  app.use(cors());
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/boards', (_req, res) => res.json(listBoards(dataDir)));

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, { cors: { origin: '*' } });
  const rooms = new Map<string, RoomEntry>();

  function emitState(entry: RoomEntry): void {
    entry.lastActive = Date.now();
    io.to(entry.room.code).emit('room_state', entry.engine.getState());
  }

  const sweep = setInterval(() => {
    for (const [code, e] of rooms) {
      if (Date.now() - e.lastActive > 2 * 3600_000) { e.engine.dispose(); rooms.delete(code); }
    }
  }, 600_000);
  sweep.unref();

  io.on('connection', (socket: Socket) => {
    const fail = (message: string): void => { socket.emit('error', { message }); };
    const entryOf = () => rooms.get(socket.data.code as string);

    /** Validates the payload, checks who is allowed, and turns game errors into `error` events. */
    function on<K extends keyof typeof Schemas>(event: K, who: Role, handler: (data: z.infer<(typeof Schemas)[K]>, entry: RoomEntry, playerId: string) => void) {
      socket.on(event as string, (raw: unknown) => {
        const parsed = Schemas[event].safeParse(raw ?? {});
        if (!parsed.success) return fail('Invalid request');
        const entry = entryOf();
        if (!entry) return fail('Room not found');
        const isHost = socket.data.role === 'host';
        const playerId = (socket.data.playerId as string | undefined) ?? '';
        if (who === 'player' && !playerId) return fail('Only players can do that');
        if (who === 'owner' && playerId !== entry.room.ownerPlayerId) return fail('Only the owner can do that');
        if (who === 'owner_or_host' && !isHost && playerId !== entry.room.ownerPlayerId) return fail('Only the owner can do that');
        try {
          handler(parsed.data as z.infer<(typeof Schemas)[K]>, entry, playerId);
        } catch (e) {
          if (e instanceof GameError) return fail(e.message);
          console.error(e);
          fail('Something went wrong');
        }
      });
    }

    socket.on('create_room', () => {
      const code = generateRoomCode((c) => rooms.has(c));
      const room = new Room(code, true, DEFAULT_SETTINGS);
      room.hostSocketId = socket.id;
      room.hostConnected = true;
      const entry: RoomEntry = { room, engine: undefined as unknown as Engine, lastActive: Date.now() };
      entry.engine = new Engine(room, {
        clock: { now: () => Date.now(), setTimer: (ms, fn) => { const t = setTimeout(fn, ms * timeScale); return () => clearTimeout(t); } },
        random,
        onChange: () => emitState(entry),
        loadBoard: (id) => loadBoard(dataDir, id)
      });
      rooms.set(code, entry);
      socket.data = { code, role: 'host' };
      socket.join(code);
      socket.emit('room_created', { roomCode: code, hostToken: room.hostToken });
      emitState(entry);
    });

    socket.on('rejoin_host', (raw: unknown) => {
      const p = Schemas.rejoin_host.safeParse(raw);
      if (!p.success) return fail('Invalid request');
      const entry = rooms.get(p.data.roomCode);
      if (!entry || entry.room.hostToken !== p.data.hostToken) return fail('Room not found');
      entry.room.hostSocketId = socket.id;
      entry.room.hostConnected = true;
      socket.data = { code: entry.room.code, role: 'host' };
      socket.join(entry.room.code);
      socket.emit('room_created', { roomCode: entry.room.code, hostToken: entry.room.hostToken });
      emitState(entry);
    });

    socket.on('join_game', (raw: unknown) => {
      const p = Schemas.join_game.safeParse(raw);
      if (!p.success) return fail('Invalid request');
      const entry = rooms.get(p.data.roomCode);
      if (!entry) return fail('Room not found');
      const name = sanitizeName(p.data.playerName);
      if (!name && !p.data.playerToken) return fail('Please enter a name');
      try {
        const { player } = entry.room.join({ socketId: socket.id, name, playerId: p.data.playerId, playerToken: p.data.playerToken });
        socket.data = { code: entry.room.code, role: 'player', playerId: player.id };
        socket.join(entry.room.code);
        socket.emit('joined', { playerId: player.id, playerToken: player.token, roomCode: entry.room.code });
        entry.engine.onConnectionChange();
        emitState(entry);
      } catch (e) {
        if (e instanceof JoinError) return fail(e.message);
        throw e;
      }
    });

    on('update_settings', 'owner_or_host', (d, e) => e.engine.updateSettings(d));
    on('none', 'owner_or_host', () => undefined);
    socket.on('start_game', () => guard('owner_or_host', (e) => e.engine.start()));
    socket.on('advance', () => guard('owner_or_host', (e) => e.engine.advance()));
    socket.on('play_again', () => guard('owner_or_host', (e) => e.engine.playAgain()));
    socket.on('judge', (raw: unknown) => {
      const p = Schemas.judge.safeParse(raw);
      if (!p.success) return fail('Invalid request');
      guard('owner_or_host', (e) => e.engine.judge(p.data.correct));
    });
    on('pick', 'player', (d, e, id) => e.engine.pick(id, d.clueId));
    on('answer', 'player', (d, e, id) => e.engine.answer(id, d.text));
    on('wager', 'player', (d, e, id) => e.engine.wager(id, d.amount));
    socket.on('buzz', () => guard('player', (e, id) => e.engine.buzz(id)));

    function guard(who: Role, fn: (entry: RoomEntry, playerId: string) => void): void {
      const entry = entryOf();
      if (!entry) return fail('Room not found');
      const playerId = (socket.data.playerId as string | undefined) ?? '';
      const isHost = socket.data.role === 'host';
      if (who === 'player' && !playerId) return fail('Only players can do that');
      if (who === 'owner_or_host' && !isHost && playerId !== entry.room.ownerPlayerId) return fail('Only the owner can do that');
      try { fn(entry, playerId); } catch (e) { if (e instanceof GameError) return fail(e.message); console.error(e); fail('Something went wrong'); }
    }

    socket.on('disconnect', () => {
      const entry = entryOf();
      if (!entry) return;
      if (socket.data.role === 'host') { if (entry.room.hostSocketId === socket.id) entry.room.hostConnected = false; return; }
      const player = entry.room.findPlayerBySocket(socket.id);
      if (!player) return;
      player.disconnect();
      entry.room.ensureOwner();
      entry.engine.onConnectionChange();
      emitState(entry);
    });
  });

  return {
    io, httpServer, rooms,
    listen(port: number): Promise<number> {
      return new Promise((resolve) => httpServer.listen(port, () => resolve((httpServer.address() as AddressInfo).port)));
    },
    close(): Promise<void> {
      return new Promise((resolve) => {
        clearInterval(sweep);
        for (const e of rooms.values()) e.engine.dispose();
        io.close();
        httpServer.close(() => resolve());
      });
    }
  };
}
