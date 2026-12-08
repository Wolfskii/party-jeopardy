import type { RoomState } from '../shared/types';
import { Face } from './Face';

export const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US')}`;

/** Players and scores. Highlights who is in control and who is answering. */
export function Scoreboard({ state }: { state: RoomState }) {
  return (
    <ul className="scoreboard">
      {state.players.map((p) => {
        const classes = ['score', p.id === state.controlPlayerId && 'control', p.id === state.buzzerId && 'buzzed', !p.isConnected && 'away', state.excludedIds.includes(p.id) && 'out'].filter(Boolean).join(' ');
        return (
          <li key={p.id} className={classes} style={{ borderColor: p.color }}>
            <span className="who" style={{ background: p.color }}><Face p={p} /> {p.name}{p.isOwner ? ' 👑' : ''}</span>
            <span className={`pts ${p.score < 0 ? 'neg' : ''}`}>{money(p.score)}</span>
          </li>
        );
      })}
    </ul>
  );
}
