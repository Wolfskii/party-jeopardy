import path from 'path';
import { describe, expect, it } from 'vitest';
import { Engine, GameError } from '../game/Engine';
import { loadBoard } from '../game/boards';
import { Room } from 'party-kit/server';
import type { Clock } from '../game/Scheduler';
import { DEFAULT_SETTINGS, TIMING } from '../shared/constants';
import type { Settings } from '../shared/types';
import { mulberry32 } from '../util/rng';

class FakeClock implements Clock {
  t = 0;
  private timers: { at: number; fn: () => void; id: number }[] = [];
  private next = 1;
  now() { return this.t; }
  setTimer(ms: number, fn: () => void) {
    const id = this.next++;
    this.timers.push({ at: this.t + ms, fn, id });
    return () => { this.timers = this.timers.filter((x) => x.id !== id); };
  }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const due = this.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x.id !== due.id);
      this.t = due.at;
      due.fn();
    }
    this.t = end;
  }
}

const dataDir = path.resolve(__dirname, '..', '..', 'data');

function setup(n: number, settings: Partial<Settings> = {}) {
  const clock = new FakeClock();
  const room = new Room<Settings>('ABCDEF', { ...DEFAULT_SETTINGS, ...settings });
  const ids = Array.from({ length: n }, (_, i) => room.join({ socketId: `s${i}`, name: `P${i}` }).player.id);
  const engine = new Engine(room, { clock, random: mulberry32(11), onChange: () => undefined, loadBoard: (id) => loadBoard(dataDir, id) });
  engine.start();
  return { clock, room, ids, engine };
}

/** Picks a clue that is not a Daily Double by trying them in order. */
function pickPlain(engine: Engine, valueIndex = 0) {
  const s = engine.getState();
  const control = s.controlPlayerId!;
  for (const cat of s.board!.categories) {
    const clue = cat.clues[valueIndex];
    if (clue.used) continue;
    engine.pick(control, clue.id);
    if (engine.getState().phase === 'wager') { engine.wager(control, 5); engine.answer(control, 'x'); engine.advance(); continue; }
    return { id: clue.id, value: clue.value };
  }
  throw new Error('no plain clue');
}

const answerOf = (id: string) => {
  const board = loadBoard(dataDir, 'sample');
  for (const r of board.rounds) for (const c of r.categories) for (const x of c.clues) if (x.id === id) return x.answer;
  throw new Error('unknown');
};

describe('Engine', () => {
  it('starts on the board with a player in control and hides every answer', () => {
    const { engine } = setup(2);
    const s = engine.getState();
    expect(s.phase).toBe('board');
    expect(s.controlPlayerId).toBeTruthy();
    expect(s.board!.categories).toHaveLength(6);
    const json = JSON.stringify(s);
    expect(json).not.toContain('Mars');
    expect(json).not.toContain('Red Planet');
  });

  it('only the player in control can pick, and a clue only once', () => {
    const { engine, ids } = setup(2);
    const control = engine.getState().controlPlayerId!;
    const other = ids.find((i) => i !== control)!;
    expect(() => engine.pick(other, 'a1-1')).toThrow(GameError);
    engine.pick(control, 'a1-1');
    expect(engine.getState().phase).toBe('clue');
  });

  it('locks buzzers while the clue is read, and punishes an early buzz', () => {
    const { engine, ids, clock } = setup(2);
    const { id } = pickPlain(engine);
    const readMs = Math.min(TIMING.readMaxMs, TIMING.readBaseMs + engine.getState().clue!.text!.length * TIMING.readPerCharMs);
    expect(() => engine.buzz(ids[0])).toThrow(/early/i);
    clock.advance(readMs - 200);
    expect(() => engine.buzz(ids[1])).toThrow(/early/i); // locked until readMs - 200 + 1000
    clock.advance(300);
    expect(engine.getState().phase).toBe('buzz');
    expect(() => engine.buzz(ids[1])).toThrow(/locked/i);
    clock.advance(TIMING.earlyLockMs);
    engine.buzz(ids[1]);
    expect(engine.getState().phase).toBe('answer');
    expect(engine.getState().buzzerId).toBe(ids[1]);
    expect(engine.getState().reveal).toBeNull();
    expect(JSON.stringify(engine.getState())).not.toContain(answerOf(id));
  });

  it('first buzz wins, correct answer scores and gives control', () => {
    const { engine, ids, clock } = setup(3);
    const { id, value } = pickPlain(engine);
    clock.advance(TIMING.readMaxMs + 10);
    engine.buzz(ids[2]);
    expect(() => engine.buzz(ids[1])).toThrow(); // already answering
    engine.answer(ids[2], answerOf(id));
    const s = engine.getState();
    expect(s.phase).toBe('reveal');
    expect(s.reveal).toMatchObject({ correct: true, playerId: ids[2], delta: value });
    expect(s.players.find((p) => p.id === ids[2])!.score).toBe(value);
    clock.advance(TIMING.revealMs + 10);
    expect(engine.getState().phase).toBe('board');
    expect(engine.getState().controlPlayerId).toBe(ids[2]);
  });

  it('wrong answer costs points and reopens the buzzers for the others', () => {
    const { engine, ids, clock } = setup(2);
    const { value } = pickPlain(engine);
    clock.advance(TIMING.readMaxMs + 10);
    engine.buzz(ids[0]);
    engine.answer(ids[0], 'definitely wrong');
    let s = engine.getState();
    expect(s.phase).toBe('buzz');
    expect(s.players.find((p) => p.id === ids[0])!.score).toBe(-value);
    expect(s.excludedIds).toEqual([ids[0]]);
    expect(() => engine.buzz(ids[0])).toThrow(/already/i);
    engine.buzz(ids[1]);
    expect(engine.getState().phase).toBe('answer');
    // Nobody left after a second wrong answer: reveal with no winner.
    engine.answer(ids[1], 'nope');
    s = engine.getState();
    expect(s.phase).toBe('reveal');
    expect(s.reveal!.correct).toBe(false);
  });

  it('answers time out as wrong and an unbuzzed clue just expires', () => {
    const { engine, ids, clock } = setup(2);
    pickPlain(engine);
    clock.advance(TIMING.readMaxMs + 10);
    engine.buzz(ids[0]);
    clock.advance(DEFAULT_SETTINGS.answerMs + 10);
    expect(engine.getState().phase).toBe('buzz');
    clock.advance(DEFAULT_SETTINGS.buzzWindowMs + 10);
    expect(engine.getState().phase).toBe('reveal');
    expect(engine.getState().reveal!.correct).toBeNull();
  });

  it('spoken mode: the owner judges', () => {
    const { engine, ids, clock } = setup(2, { answerMode: 'spoken' });
    const { value } = pickPlain(engine);
    clock.advance(TIMING.readMaxMs + 10);
    engine.buzz(ids[0]);
    expect(() => engine.answer(ids[0], 'typed')).toThrow(GameError);
    engine.judge(true);
    expect(engine.getState().players.find((p) => p.id === ids[0])!.score).toBe(value);
  });

  it('Daily Double: wager is capped, only the picker answers, text is hidden until the wager', () => {
    const { engine, clock } = setup(2);
    const control = engine.getState().controlPlayerId!;
    // Find the Daily Double by trying every clue until one asks for a wager.
    const board = engine.getState().board!;
    let found = false;
    for (const cat of board.categories) {
      for (const c of cat.clues) {
        if (found) break;
        const live = engine.getState();
        if (live.phase !== 'board') break;
        engine.pick(control, c.id);
        if (engine.getState().phase === 'wager') { found = true; break; }
        clock.advance(TIMING.readMaxMs + 10); // no buzz, clue expires
        clock.advance(DEFAULT_SETTINGS.buzzWindowMs + 10);
        clock.advance(TIMING.revealMs + 10);
      }
      if (found) break;
    }
    expect(found).toBe(true);
    const w = engine.getState();
    expect(w.clue!.text).toBeNull();
    expect(w.wagerMax).toBe(1000);
    engine.wager(control, 999999);
    const a = engine.getState();
    expect(a.phase).toBe('answer');
    expect(a.clue!.value).toBe(1000);
    expect(a.clue!.text).toBeTruthy();
    expect(a.buzzerId).toBe(control);
    engine.answer(control, 'wrong');
    expect(engine.getState().phase).toBe('reveal');
    expect(engine.getState().players.find((p) => p.id === control)!.score).toBe(-1000);
  });

  it('plays a whole 1-round game through the final to game over, then again', () => {
    const { engine, ids, clock } = setup(2);
    // Answer every clue correctly as player 0 so they have points for the final.
    for (let guard = 0; guard < 300 && engine.getState().phase !== 'final_wager' && engine.getState().phase !== 'game_over'; guard++) {
      const s = engine.getState();
      if (s.phase === 'board') {
        const control = s.controlPlayerId!;
        const clue = s.board!.categories.flatMap((c) => c.clues).find((c) => !c.used)!;
        engine.pick(control, clue.id);
      } else if (s.phase === 'wager') {
        engine.wager(s.controlPlayerId!, 5);
        engine.answer(s.controlPlayerId!, answerOf(s.clue!.id));
      } else if (s.phase === 'clue') {
        clock.advance(TIMING.readMaxMs + TIMING.earlyLockMs + 10);
        engine.buzz(ids[0]);
        engine.answer(ids[0], answerOf(s.clue!.id));
      } else if (s.phase === 'reveal') {
        engine.advance();
      }
    }
    const f = engine.getState();
    expect(f.phase).toBe('final_wager');
    expect(f.final!.clue).toBeNull();
    expect(f.final!.finalists).toEqual([ids[0]]);
    const score = f.players.find((p) => p.id === ids[0])!.score;
    expect(score).toBeGreaterThan(0);
    engine.wager(ids[0], score + 5000); // clamped to score
    expect(engine.getState().phase).toBe('final_answer');
    expect(engine.getState().final!.clue).toBeTruthy();
    expect(engine.getState().final!.results).toBeNull();
    engine.answer(ids[0], 'Nobel');
    const r = engine.getState().final!;
    expect(r.results![0]).toMatchObject({ correct: true, wager: score, scoreAfter: score * 2 });
    engine.advance();
    expect(engine.getState().phase).toBe('game_over');
    engine.playAgain();
    expect(engine.getState().phase).toBe('lobby');
    expect(engine.getState().players.every((p) => p.score === 0)).toBe(true);
  });
});
