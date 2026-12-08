import { io as client, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createGameServer } from '../app';

const game = createGameServer({ seed: 1 });
let port = 0;
beforeAll(async () => { port = await game.listen(0); });
afterAll(async () => { await game.close(); });

const once = <T>(s: Socket, ev: string) => new Promise<T>((res) => s.once(ev, res));

it('host creates a room, two players join, owner starts the game', async () => {
  const host = client(`http://localhost:${port}`);
  const created = once<{ roomCode: string }>(host, 'room_created');
  host.emit('create_room', {});
  const { roomCode } = await created;

  const a = client(`http://localhost:${port}`);
  const b = client(`http://localhost:${port}`);
  a.emit('join_game', { roomCode, playerName: 'Ann' });
  await once(a, 'joined');
  b.emit('join_game', { roomCode, playerName: 'Bob' });
  await once(b, 'joined');

  const started = new Promise<any>((res) => host.on('room_state', (s) => s.phase === 'board' && res(s)));
  a.emit('start_game', {});
  const state = await started;
  expect(state.players).toHaveLength(2);
  expect(state.controlPlayerId).toBeTruthy();
  [host, a, b].forEach((s) => s.close());
});
