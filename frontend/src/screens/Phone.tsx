import { useEffect, useState } from 'react';
import { BackToParty, JoinForm, ProfileEditor, useCountdown, type PartyConnection } from 'party-kit/client';
import { Face } from '../components/Face';
import { Scoreboard, money } from '../components/Scoreboard';
import type { RoomState } from '../shared/types';

type Emit = (ev: string, payload?: unknown) => void;

export function Phone({ conn, code }: { conn: PartyConnection<RoomState>; code: string }) {
  const { state, error, me, emit, join, updateProfile, sendDraft, clockOffset, partyLobby, restoring, closedMessage } = conn;
  const mine = state?.players.find((p) => p.id === me?.playerId);

  if (!mine || !state) {
    if (restoring) return <main className="phone center"><h1 className="logo">Party Jeopardy</h1><p>Getting your seat back…</p></main>;
    return (
      <main className="phone">
        <JoinForm roomCode={code} error={error ?? closedMessage} title={<h1 className="logo">Party Jeopardy</h1>} onJoin={join} onDraft={sendDraft} />
      </main>
    );
  }

  return (
    <main className="phone">
      <header>
        {state.phase === 'lobby'
          ? <><ProfileEditor me={mine} onChange={updateProfile} /><BackToParty available={partyLobby} role="player" emit={emit} isOwner={mine.isOwner} /></>
          : <span className="who" style={{ background: mine.color }}><Face p={mine} size={22} /> {mine.name}{mine.isOwner ? ' 👑' : ''}</span>}
        {state.phase !== 'lobby' && <strong className={mine.score < 0 ? 'neg' : ''}>{money(mine.score)}</strong>}
      </header>
      <Body state={state} meId={mine.id} owner={mine.isOwner} emit={emit} clockOffset={clockOffset} />
      {error && <p className="err">{error}</p>}
    </main>
  );
}

function Timer({ deadline, clockOffset }: { deadline: number | null; clockOffset: number }) {
  const left = useCountdown(deadline, clockOffset);
  return left == null ? null : <span className={`clock small ${left <= 5 ? 'hurry' : ''}`}>{left}</span>;
}

function Body({ state, meId, owner, emit, clockOffset }: { state: RoomState; meId: string; owner: boolean; emit: Emit; clockOffset: number }) {
  const control = state.controlPlayerId === meId;
  const buzzer = state.players.find((p) => p.id === state.buzzerId);
  const mineScore = state.players.find((p) => p.id === meId)!.score;
  const spoken = state.settings.answerMode === 'spoken';

  switch (state.phase) {
    case 'lobby':
      return <PhoneLobby state={state} owner={owner} emit={emit} />;

    case 'board':
      return control ? (
        <section className="stack">
          <div className="row"><h2>Your pick!</h2><Timer deadline={state.deadline} clockOffset={clockOffset} /></div>
          <div className="mini-grid" style={{ gridTemplateColumns: `repeat(${state.board!.categories.length}, 1fr)` }}>
            {state.board!.categories.map((c) => <div key={c.id} className="mini-cat" title={c.title}>{c.title}</div>)}
            {state.board!.categories[0].clues.map((_, row) => state.board!.categories.map((c) => {
              const x = c.clues[row];
              return <button key={x.id} disabled={x.used} className="mini-cell" onClick={() => emit('pick', { clueId: x.id })}>{x.used ? '' : x.value}</button>;
            }))}
          </div>
          <p className="muted">Tap a value to choose a clue. Categories run left to right: {state.board!.categories.map((c) => c.title).join(', ')}.</p>
        </section>
      ) : (
        <p className="center muted">{state.players.find((p) => p.id === state.controlPlayerId)?.name} is picking a clue…</p>
      );

    case 'wager':
      return control ? (
        <WagerForm title="DAILY DOUBLE!" hint={`Category: ${state.clue?.category}. Wager up to ${money(state.wagerMax ?? 0)}.`} min={5} max={state.wagerMax ?? 5} onSubmit={(n) => emit('wager', { amount: n })} deadline={state.deadline} clockOffset={clockOffset} />
      ) : <p className="center muted">{state.players.find((p) => p.id === state.controlPlayerId)?.name} found the Daily Double!</p>;

    case 'clue':
    case 'buzz': {
      const out = state.excludedIds.includes(meId);
      const open = state.phase === 'buzz' && !out;
      return (
        <section className="stack center">
          <p className="muted">{state.clue?.category} · {money(state.clue?.value ?? 0)}</p>
          <p className="bubble">{state.clue?.text}</p>
          <button className={`buzz ${open ? 'open' : ''}`} disabled={out} onPointerDown={() => emit('buzz')}>
            {out ? 'Already tried' : open ? 'BUZZ!' : 'Wait…'}
          </button>
          {state.phase === 'buzz' && <Timer deadline={state.deadline} clockOffset={clockOffset} />}
        </section>
      );
    }

    case 'answer': {
      const iAnswer = state.buzzerId === meId;
      return (
        <section className="stack center">
          <p className="bubble">{state.clue?.text}</p>
          {iAnswer ? (
            spoken ? (
              <p className="status">🎤 Say your answer out loud! <Timer deadline={state.deadline} clockOffset={clockOffset} /></p>
            ) : (
              <AnswerForm onSubmit={(t) => emit('answer', { text: t })} deadline={state.deadline} clockOffset={clockOffset} />
            )
          ) : (
            <p className="muted">{buzzer?.name} is answering…</p>
          )}
          {spoken && owner && (
            <div className="row">
              <button className="primary" onClick={() => emit('judge', { correct: true })}>✅ Correct</button>
              <button className="bad" onClick={() => emit('judge', { correct: false })}>❌ Wrong</button>
            </div>
          )}
        </section>
      );
    }

    case 'reveal': {
      const r = state.reveal!;
      const who = state.players.find((p) => p.id === r.playerId);
      return (
        <section className="stack center">
          <p className="muted">The answer is</p>
          <p className="bubble">{r.answer}</p>
          {r.correct === true && <p className="status right">{who?.name} +{money(r.delta)}</p>}
          {r.correct === false && <p className="status wrong">{who?.name} {money(r.delta)}</p>}
          {r.correct === null && <p className="status">Nobody buzzed in</p>}
          {owner && <button className="ghost" onClick={() => emit('advance')}>Skip ▶</button>}
        </section>
      );
    }

    case 'final_wager': {
      const f = state.final!;
      if (!f.finalists.includes(meId)) return <p className="center muted">Only players with points play the final. Watch the screen!</p>;
      if (f.wagered.includes(meId)) return <p className="center">✅ Wager locked in</p>;
      return <WagerForm title="FINAL" hint={`Category: ${f.category}. Secret wager, up to ${money(mineScore)}.`} min={0} max={mineScore} onSubmit={(n) => emit('wager', { amount: n })} deadline={state.deadline} clockOffset={clockOffset} />;
    }

    case 'final_answer': {
      const f = state.final!;
      if (!f.finalists.includes(meId)) return <p className="center muted">Watch the screen!</p>;
      if (f.answered.includes(meId)) return <p className="center">✅ Answer locked in</p>;
      return (
        <section className="stack">
          <p className="bubble">{f.clue}</p>
          <AnswerForm onSubmit={(t) => emit('answer', { text: t })} deadline={state.deadline} clockOffset={clockOffset} />
        </section>
      );
    }

    case 'final_reveal':
      return (
        <section className="stack center">
          <p>Look at the big screen! 📺</p>
          {owner && <button className="primary" onClick={() => emit('advance')}>Continue ▶</button>}
        </section>
      );

    case 'game_over':
      return (
        <section className="stack center">
          <h2>Game over!</h2>
          <Scoreboard state={state} />
          {owner ? <button className="primary" onClick={() => emit('play_again')}>Play again</button> : <p className="muted">Waiting for the owner…</p>}
        </section>
      );
  }
}

function PhoneLobby({ state, owner, emit }: { state: RoomState; owner: boolean; emit: Emit }) {
  const s = state.settings;
  return (
    <section className="stack">
      <p>{state.players.length} in the room.</p>
      {owner ? (
        <>
          <h3>Rounds</h3>
          <div className="chips">
            {([1, 2] as const).map((n) => <button key={n} className={`chip ${s.rounds === n ? 'on' : ''}`} onClick={() => emit('update_settings', { rounds: n })}>{n === 1 ? '1 round + final' : '2 rounds + final'}</button>)}
          </div>
          <h3>Answers</h3>
          <div className="chips">
            <button className={`chip ${s.answerMode === 'typed' ? 'on' : ''}`} onClick={() => emit('update_settings', { answerMode: 'typed' })}>Typed (auto-judged)</button>
            <button className={`chip ${s.answerMode === 'spoken' ? 'on' : ''}`} onClick={() => emit('update_settings', { answerMode: 'spoken' })}>Spoken (you judge)</button>
          </div>
          <button className="primary" onClick={() => emit('start_game')}>Start the game</button>
        </>
      ) : <p className="muted">Waiting for the owner to start…</p>}
    </section>
  );
}

function AnswerForm({ onSubmit, deadline, clockOffset }: { onSubmit: (t: string) => void; deadline: number | null; clockOffset: number }) {
  const [text, setText] = useState('');
  useEffect(() => setText(''), [deadline]);
  return (
    <div className="stack">
      <div className="row"><span className="muted">Your answer</span><Timer deadline={deadline} clockOffset={clockOffset} /></div>
      <input autoFocus value={text} maxLength={80} placeholder="Type your answer" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onSubmit(text)} />
      <button className="primary" onClick={() => onSubmit(text)}>Submit</button>
    </div>
  );
}

function WagerForm({ title, hint, min, max, onSubmit, deadline, clockOffset }: { title: string; hint: string; min: number; max: number; onSubmit: (n: number) => void; deadline: number | null; clockOffset: number }) {
  const [amount, setAmount] = useState(Math.max(min, Math.min(max, Math.round(max / 2))));
  return (
    <section className="stack">
      <div className="row"><h2>{title}</h2><Timer deadline={deadline} clockOffset={clockOffset} /></div>
      <p className="muted">{hint}</p>
      <input type="number" inputMode="numeric" value={amount} min={min} max={max} onChange={(e) => setAmount(Number(e.target.value))} />
      <div className="chips">
        <button className="chip" onClick={() => setAmount(min)}>Min</button>
        <button className="chip" onClick={() => setAmount(Math.round(max / 2))}>Half</button>
        <button className="chip" onClick={() => setAmount(max)}>All in</button>
      </div>
      <button className="primary" onClick={() => onSubmit(Math.min(max, Math.max(min, amount)))}>Lock in {money(Math.min(max, Math.max(min, amount)))}</button>
    </section>
  );
}
