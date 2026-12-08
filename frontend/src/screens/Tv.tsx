import { useEffect, type CSSProperties } from 'react';
import { BackToParty, JoinQrCode, useCountdown, type PartyConnection } from 'party-kit/client';
import type { PartyDraft } from 'party-kit/shared';
import { Face } from '../components/Face';
import { Scoreboard, money } from '../components/Scoreboard';
import type { RoomState } from '../shared/types';

export function Tv({ conn }: { conn: PartyConnection<RoomState> }) {
  const { state, emit, error, clockOffset, drafts, partyLobby } = conn;
  const clue = state?.clue;
  const spoken = state && (state.phase === 'clue' || (state.phase === 'answer' && clue?.dailyDouble)) ? clue?.text : null;
  const finalClue = state?.phase === 'final_answer' ? state.final?.clue : null;
  useEffect(() => { speak(spoken ?? finalClue ?? null); }, [spoken, finalClue]);

  if (!state) return <main className="tv center"><h1 className="logo">Party Jeopardy</h1><p>Connecting…</p></main>;
  const name = (id: string | null) => state.players.find((p) => p.id === id);
  return (
    <main className="tv">
      <header><h1 className="logo">Party Jeopardy</h1><span className="header-right"><BackToParty available={partyLobby} role="host" emit={emit} /><span className="code-small">{state.code}</span></span></header>
      <div className="stage">
        {state.phase === 'lobby' && <Lobby state={state} drafts={drafts} />}
        {state.phase === 'board' && <BoardScreen state={state} clockOffset={clockOffset} />}
        {state.phase === 'wager' && (
          <div className="card center"><p className="dd">DAILY DOUBLE!</p><h2>{state.clue?.category}</h2><p>{name(state.controlPlayerId)?.name} is placing a wager…</p></div>
        )}
        {(state.phase === 'clue' || state.phase === 'buzz' || state.phase === 'answer' || state.phase === 'reveal') && <ClueScreen state={state} clockOffset={clockOffset} />}
        {state.phase.startsWith('final') && <FinalScreen state={state} clockOffset={clockOffset} emit={emit} />}
        {state.phase === 'game_over' && <GameOver state={state} emit={emit} />}
      </div>
      {state.phase !== 'lobby' && <Scoreboard state={state} />}
      {error && <p className="err">{error}</p>}
    </main>
  );
}

function speak(text: string | null) {
  if (typeof speechSynthesis === 'undefined') return;
  speechSynthesis.cancel();
  if (text) speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

function Lobby({ state, drafts }: { state: RoomState; drafts: PartyDraft[] }) {
  const empty = state.players.length === 0 && drafts.length === 0;
  return (
    <section className="jp-lobby">
      <div className="jp-category">
        {state.settings.rounds === 1 ? 'One round + final' : 'Two rounds + final'}
        <span>{state.settings.answerMode === 'typed' ? 'typed answers' : 'spoken answers'}</span>
      </div>
      <JoinQrCode roomCode={state.code} wide className="jp-join" />
      {empty ? <p className="jp-waiting">Waiting for contestants…</p> : <Podiums players={state.players} drafts={drafts} />}
      {state.players.length > 0 && <p className="muted">The owner (👑) starts the game from their phone.</p>}
    </section>
  );
}

/** Contestants behind game-show podiums: photo or emoji in a spotlight, score display, handwritten name, googly eyes.
 *  People still on the join screen stand at a dimmed podium with typing dots. */
function Podiums({ players, drafts }: { players: RoomState['players']; drafts: PartyDraft[] }) {
  const googly = <span className="jp-googly" aria-hidden><i><b /></i><i><b /></i></span>;
  return (
    <ul className="jp-podiums">
      {players.map((p, i) => (
        <li key={p.id} className={`jp-podium ${p.isConnected ? '' : 'away'}`} style={{ '--c': p.color, '--i': i } as CSSProperties}>
          <span className="jp-spot">
            {p.photo ? <img className="jp-photo" src={p.photo} alt="" /> : <span className="jp-face">{p.avatar}</span>}
            {p.isOwner && <span className="jp-crown">👑</span>}
          </span>
          <span className="jp-desk">
            <span className="jp-score">{money(p.score)}</span>
            <span className="jp-name">{googly}{p.name}</span>
          </span>
        </li>
      ))}
      {drafts.map((d, i) => (
        <li key={d.id} className="jp-podium ghost" style={{ '--c': '#9a9cc9', '--i': players.length + i } as CSSProperties}>
          <span className="jp-spot">{d.photo ? <img className="jp-photo" src={d.photo} alt="" /> : <span className="jp-face">{d.emoji}</span>}</span>
          <span className="jp-desk">
            <span className="jp-score">$—</span>
            <span className="jp-name">{d.name || 'Joining'} <span className="pk-typing" aria-label="typing"><i /><i /><i /></span></span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Timer({ deadline, clockOffset }: { deadline: number | null; clockOffset: number }) {
  const left = useCountdown(deadline, clockOffset);
  return left == null ? null : <span className={`clock ${left <= 5 ? 'hurry' : ''}`}>{left}</span>;
}

function BoardScreen({ state, clockOffset }: { state: RoomState; clockOffset: number }) {
  const b = state.board!;
  const picker = state.players.find((p) => p.id === state.controlPlayerId);
  return (
    <section className="board-wrap">
      <p className="muted">Round {b.round} of {b.roundCount}</p>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${b.categories.length}, 1fr)` }}>
        {b.categories.map((c) => <div key={c.id} className="cat">{c.title}</div>)}
        {b.categories[0].clues.map((_, row) => b.categories.map((c) => {
          const x = c.clues[row];
          return <div key={x.id} className={`cell ${x.used ? 'used' : ''}`}>{x.used ? '' : money(x.value)}</div>;
        }))}
      </div>
      <p className="prompt"><span className="who" style={{ background: picker?.color }}><Face p={picker} /> {picker?.name}</span> picks a clue <Timer deadline={state.deadline} clockOffset={clockOffset} /></p>
    </section>
  );
}

function ClueScreen({ state, clockOffset }: { state: RoomState; clockOffset: number }) {
  const c = state.clue!;
  const buzzer = state.players.find((p) => p.id === state.buzzerId);
  const wrong = state.lastWrong && state.players.find((p) => p.id === state.lastWrong!.playerId);
  const r = state.reveal;
  const who = r?.playerId ? state.players.find((p) => p.id === r.playerId) : null;
  return (
    <section className="card clue">
      <p className="muted">{c.category} · {money(c.value)}{c.dailyDouble ? ' · DAILY DOUBLE' : ''}</p>
      <h2 className="clue-text">{c.text}</h2>
      {state.phase === 'clue' && <p className="status locked">🔒 Listen up… buzzers open soon</p>}
      {state.phase === 'buzz' && <p className="status open">🔔 BUZZ IN! <Timer deadline={state.deadline} clockOffset={clockOffset} /></p>}
      {state.phase === 'answer' && <p className="status">🎤 <span className="who" style={{ background: buzzer?.color }}><Face p={buzzer} /> {buzzer?.name}</span> is answering <Timer deadline={state.deadline} clockOffset={clockOffset} /></p>}
      {wrong && state.lastWrong && state.phase !== 'reveal' && <p className="status wrong">❌ {wrong.name}{state.lastWrong.said ? ` said “${state.lastWrong.said}”` : ' ran out of time'} ({money(state.lastWrong.delta)})</p>}
      {r && (
        <div className="answer">
          <p className="muted">The answer is</p>
          <p className="answer-text">{r.answer}</p>
          {r.correct === true && <p className="status right">✅ {who?.name} got it! +{money(r.delta)}</p>}
          {r.correct === false && <p className="status wrong">❌ {who?.name}{r.said ? ` said “${r.said}”` : ''} {money(r.delta)}</p>}
          {r.correct === null && <p className="status">Nobody buzzed in</p>}
        </div>
      )}
    </section>
  );
}

function FinalScreen({ state, clockOffset, emit }: { state: RoomState; clockOffset: number; emit: (ev: string) => void }) {
  const f = state.final!;
  const players = f.finalists.map((id) => state.players.find((p) => p.id === id)!).filter(Boolean);
  return (
    <section className="card center">
      <p className="dd">FINAL</p>
      <h2>{f.category}</h2>
      {f.clue && <p className="clue-text">{f.clue}</p>}
      {state.phase === 'final_wager' && <p className="status">Place your secret wagers <Timer deadline={state.deadline} clockOffset={clockOffset} /></p>}
      {state.phase === 'final_answer' && <p className="status">Write your answer <Timer deadline={state.deadline} clockOffset={clockOffset} /></p>}
      {state.phase !== 'final_reveal' && (
        <ul className="players">{players.map((p) => <li key={p.id} style={{ background: p.color }}><Face p={p} /> {p.name} {(state.phase === 'final_wager' ? f.wagered : f.answered).includes(p.id) ? '✅' : '…'}</li>)}</ul>
      )}
      {state.phase === 'final_reveal' && f.results && (
        <>
          <p className="muted">The answer is</p>
          <p className="answer-text">{f.correctAnswer}</p>
          <ul className="final-results">
            {f.results.map((x) => {
              const p = state.players.find((q) => q.id === x.playerId)!;
              return <li key={x.playerId}><span className="who" style={{ background: p.color }}><Face p={p} /> {p.name}</span> “{x.answer || '—'}” {x.correct ? '✅' : '❌'} wagered {money(x.wager)} → <strong>{money(x.scoreAfter)}</strong></li>;
            })}
          </ul>
          <button className="primary" onClick={() => emit('advance')}>Continue ▶</button>
        </>
      )}
    </section>
  );
}

function GameOver({ state, emit }: { state: RoomState; emit: (ev: string) => void }) {
  const ranked = [...state.players].sort((a, b) => b.score - a.score);
  return (
    <section className="card center">
      <h2 className="big">🏆 {ranked[0]?.name} wins!</h2>
      <ol className="podium">
        {ranked.map((p, i) => <li key={p.id}><span className="medal">{['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`}</span> <span className="who" style={{ background: p.color }}><Face p={p} /> {p.name}</span> <strong>{money(p.score)}</strong></li>)}
      </ol>
      <button className="primary" onClick={() => emit('play_again')}>Play again</button>
    </section>
  );
}
