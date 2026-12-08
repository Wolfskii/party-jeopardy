import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { RoomState } from '../shared/types';

const SERVER = (import.meta.env.VITE_SOCKET_URL as string | undefined) || undefined;
const HOST_KEY = 'pjy.host';
const playerKey = (code: string) => `pjy.player.${code}`;

export interface Me { playerId: string; playerToken: string }

/** Socket + state for the TV (`role: 'host'`) or a phone (`role: 'player'` with a room code). */
export function useGame(role: 'host' | 'player', code?: string) {
  const socketRef = useRef<Socket | null>(null);
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [clockOffset, setClockOffset] = useState(0);

  useEffect(() => {
    const s = SERVER ? io(SERVER) : io();
    socketRef.current = s;

    s.on('connect', () => {
      if (role === 'host') {
        const saved = sessionStorage.getItem(HOST_KEY);
        if (saved) s.emit('rejoin_host', JSON.parse(saved));
        else s.emit('create_room', {});
      } else if (code) {
        const saved = sessionStorage.getItem(playerKey(code));
        if (saved) s.emit('join_game', { roomCode: code, playerName: '', ...JSON.parse(saved) });
      }
    });
    s.on('room_created', (r: { roomCode: string; hostToken: string }) => {
      sessionStorage.setItem(HOST_KEY, JSON.stringify({ roomCode: r.roomCode, hostToken: r.hostToken }));
    });
    s.on('room_state', (st: RoomState) => { setState(st); setClockOffset(st.now - Date.now()); });
    s.on('joined', (j: { playerId: string; playerToken: string; roomCode: string }) => {
      sessionStorage.setItem(playerKey(j.roomCode), JSON.stringify({ playerId: j.playerId, playerToken: j.playerToken }));
      setMe({ playerId: j.playerId, playerToken: j.playerToken });
      setError(null);
    });
    s.on('error', (e: { message: string }) => {
      setError(e.message);
      // A stale host session (server restarted): start a fresh room.
      if (role === 'host' && e.message === 'Room not found') {
        sessionStorage.removeItem(HOST_KEY);
        s.emit('create_room', {});
      }
      if (role === 'player' && code && e.message === 'Room not found') sessionStorage.removeItem(playerKey(code));
    });
    return () => { s.close(); };
  }, [role, code]);

  const emit = useCallback((ev: string, payload: unknown = {}) => { setError(null); socketRef.current?.emit(ev, payload); }, []);
  const join = useCallback((name: string) => { if (code) emit('join_game', { roomCode: code, playerName: name }); }, [code, emit]);
  return { state, error, me, emit, join, clockOffset };
}

/** Seconds left until a server-clock deadline; null when there is no deadline. */
export function useCountdown(deadline: number | null | undefined, clockOffset: number): number | null {
  const [, tick] = useState(0);
  useEffect(() => {
    if (deadline == null) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [deadline]);
  if (deadline == null) return null;
  return Math.max(0, Math.ceil((deadline - (Date.now() + clockOffset)) / 1000));
}
