import { DAILY_DOUBLES_PER_ROUND, MIN_PLAYERS, MIN_WAGER, TIMING } from '../shared/constants';
import type { Board, BoardView, Clue, ClueView, FinalResult, FinalView, Phase, RevealView, RoomState, Settings } from '../shared/types';
import { shuffle } from '../util/rng';
import { isCorrect } from './boards';
import { GameError, type Room } from 'party-kit/server';
import { Scheduler, type Clock } from './Scheduler';

export { GameError };

export interface EngineDeps {
  clock: Clock;
  random: () => number;
  onChange: () => void;
  loadBoard: (id: string) => Board;
}

interface Current {
  clue: Clue;
  category: string;
  /** Points at stake: the clue value, or the wager on a Daily Double. */
  value: number;
  dailyDouble: boolean;
}

/**
 * Server-owned game state. No socket code in here.
 * lobby -> board -> (wager ->) clue -> buzz -> answer -> (buzz again after a wrong answer) -> reveal -> board ...
 * -> final_wager -> final_answer -> final_reveal -> game_over.
 * Buzz order is decided by the order the server handles the messages, never by a client timestamp.
 */
export class Engine {
  phase: Phase = 'lobby';
  readonly scheduler: Scheduler;

  private board: Board | null = null;
  private roundIdx = 0;
  private used = new Set<string>();
  private dailyDoubles = new Set<string>();
  private control: string | null = null;
  private cur: Current | null = null;
  private buzzer: string | null = null;
  private excluded = new Set<string>();
  private lockedUntil = new Map<string, number>();
  private lastWrong: { playerId: string; said: string | null; delta: number } | null = null;
  private revealView: RevealView | null = null;
  private deadline: number | null = null;
  private wagerMax: number | null = null;

  private finalists: string[] = [];
  private finalWagers = new Map<string, number>();
  private finalAnswers = new Map<string, string>();
  private finalResults: FinalResult[] | null = null;

  /** Money per player. Kept here: party-kit players carry no game data. */
  private scores = new Map<string, number>();
  score(id: string): number { return this.scores.get(id) ?? 0; }
  private addScore(id: string, delta: number): number { const v = this.score(id) + delta; this.scores.set(id, v); return v; }

  constructor(private readonly room: Room<Settings>, private readonly deps: EngineDeps) {
    this.scheduler = new Scheduler(deps.clock);
  }

  private get now(): number {
    return this.deps.clock.now();
  }

  // ---------- Lobby ----------

  updateSettings(patch: Partial<Settings>): void {
    if (this.phase !== 'lobby') throw new GameError('Settings can only change in the lobby');
    this.room.settings = { ...this.room.settings, ...patch };
    this.deps.onChange();
  }

  start(): void {
    if (this.phase !== 'lobby') throw new GameError('The game has already started');
    const players = this.room.connectedPlayers();
    if (players.length < MIN_PLAYERS) throw new GameError(`You need at least ${MIN_PLAYERS} player`);
    try {
      this.board = this.deps.loadBoard(this.room.settings.boardId);
    } catch {
      throw new GameError('That board could not be loaded');
    }
    this.scores.clear();
    this.roundIdx = 0;
    this.control = shuffle(players.map((p) => p.id), this.deps.random)[0];
    this.startRound();
  }

  private startRound(): void {
    const round = this.board!.rounds[this.roundIdx];
    this.used.clear();
    // Daily Doubles hide on harder (400+) clues.
    const candidates = shuffle(round.categories.flatMap((c) => c.clues).filter((c) => c.value >= 400), this.deps.random);
    this.dailyDoubles = new Set(candidates.slice(0, DAILY_DOUBLES_PER_ROUND[this.roundIdx] ?? 1).map((c) => c.id));
    this.toBoard();
  }

  // ---------- Board ----------

  private toBoard(): void {
    this.cur = null;
    this.buzzer = null;
    this.revealView = null;
    this.lastWrong = null;
    this.excluded.clear();
    this.ensureControl();
    this.phase = 'board';
    this.deadline = this.now + TIMING.pickMs;
    this.scheduler.after('pick', TIMING.pickMs, () => this.autoPick());
    this.deps.onChange();
  }

  private ensureControl(): void {
    const c = this.control ? this.room.getPlayer(this.control) : undefined;
    if (c?.isConnected) return;
    const next = this.room.connectedPlayers()[0] ?? this.room.players[0];
    this.control = next ? next.id : null;
  }

  private roundClues(): Clue[] {
    return this.board!.rounds[this.roundIdx].categories.flatMap((c) => c.clues);
  }

  private autoPick(): void {
    if (this.phase !== 'board' || !this.control) return;
    const open = this.roundClues().filter((c) => !this.used.has(c.id));
    if (open.length === 0) return;
    this.pick(this.control, open[Math.floor(this.deps.random() * open.length)].id);
  }

  pick(playerId: string, clueId: string): void {
    if (this.phase !== 'board') throw new GameError('Wait for the board');
    if (playerId !== this.control) throw new GameError('Only the player in control picks');
    const category = this.board!.rounds[this.roundIdx].categories.find((c) => c.clues.some((x) => x.id === clueId));
    const clue = category?.clues.find((x) => x.id === clueId);
    if (!category || !clue) throw new GameError('Unknown clue');
    if (this.used.has(clueId)) throw new GameError('That clue is already gone');

    this.scheduler.cancelTag('pick');
    this.used.add(clueId);
    const mult = this.roundIdx + 1;
    const dd = this.dailyDoubles.has(clueId);
    this.cur = { clue, category: category.title, value: clue.value * mult, dailyDouble: dd };
    this.excluded.clear();
    this.lastWrong = null;
    this.buzzer = null;

    if (dd) {
      const score = this.score(playerId);
      this.wagerMax = Math.max(score, 1000 * mult);
      this.phase = 'wager';
      this.deadline = this.now + TIMING.wagerMs;
      this.scheduler.after('wager', TIMING.wagerMs, () => this.wager(playerId, MIN_WAGER));
      this.deps.onChange();
    } else {
      const ms = Math.min(TIMING.readMaxMs, TIMING.readBaseMs + clue.clue.length * TIMING.readPerCharMs);
      this.phase = 'clue';
      this.deadline = null;
      this.scheduler.after('read', ms, () => this.openBuzzers());
      this.deps.onChange();
    }
  }

  // ---------- Buzzing and answering ----------

  private openBuzzers(): void {
    if (this.phase !== 'clue' && this.phase !== 'buzz' && this.phase !== 'answer') return;
    const everyoneOut = this.room.connectedPlayers().every((p) => this.excluded.has(p.id));
    if (everyoneOut) return this.finishClue(null, null, null, 0);
    this.phase = 'buzz';
    this.buzzer = null;
    const ms = this.room.settings.buzzWindowMs;
    this.deadline = this.now + ms;
    this.scheduler.after('buzz', ms, () => this.finishClue(null, null, null, 0));
    this.deps.onChange();
  }

  buzz(playerId: string): void {
    const p = this.room.getPlayer(playerId);
    if (!p) throw new GameError('You are not in this game');
    if (this.phase === 'clue') {
      // Buzzing before the buzzers open locks you out for a moment.
      this.lockedUntil.set(playerId, this.now + TIMING.earlyLockMs);
      throw new GameError('Too early! Wait for the buzzers');
    }
    if (this.phase !== 'buzz') throw new GameError('The buzzers are closed');
    if (this.excluded.has(playerId)) throw new GameError('You already had a go at this one');
    if ((this.lockedUntil.get(playerId) ?? 0) > this.now) throw new GameError('Locked out for a moment');
    this.scheduler.cancelTag('buzz');
    this.startAnswer(playerId);
  }

  private startAnswer(playerId: string): void {
    this.buzzer = playerId;
    this.phase = 'answer';
    const ms = this.room.settings.answerMs;
    this.deadline = this.now + ms;
    this.scheduler.after('answer', ms, () => this.resolveAnswer(false, null));
    this.deps.onChange();
  }

  /** Typed mode: the buzzed player (or the Daily Double player) hands in their answer. */
  answer(playerId: string, text: string): void {
    if (this.phase === 'final_answer') return this.finalAnswer(playerId, text);
    if (this.phase !== 'answer') throw new GameError('Nothing to answer right now');
    if (playerId !== this.buzzer) throw new GameError('It is not your turn to answer');
    if (this.room.settings.answerMode !== 'typed') throw new GameError('Say your answer out loud');
    const said = text.replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, 80);
    this.resolveAnswer(isCorrect(said, this.cur!.clue.answer, this.cur!.clue.accept), said);
  }

  /** Spoken mode: the owner (or host) says whether the answer was right. */
  judge(correct: boolean): void {
    if (this.phase !== 'answer') throw new GameError('Nothing to judge right now');
    if (this.room.settings.answerMode !== 'spoken') throw new GameError('Answers are judged automatically');
    this.resolveAnswer(correct, null);
  }

  private resolveAnswer(correct: boolean, said: string | null): void {
    if (this.phase !== 'answer' || !this.cur || !this.buzzer) return;
    this.scheduler.cancelTag('answer');
    const player = this.room.getPlayer(this.buzzer)!;
    const value = this.cur.value;
    if (correct) {
      this.addScore(player.id, value);
      this.control = player.id;
      return this.finishClue(true, player.id, said, value);
    }
    this.addScore(player.id, -value);
    this.lastWrong = { playerId: player.id, said, delta: -value };
    this.excluded.add(player.id);
    const someoneLeft = !this.cur.dailyDouble && this.room.connectedPlayers().some((p) => !this.excluded.has(p.id));
    if (someoneLeft) {
      this.openBuzzers();
    } else {
      this.finishClue(false, player.id, said, -value);
    }
  }

  private finishClue(correct: boolean | null, playerId: string | null, said: string | null, delta: number): void {
    if (!this.cur) return;
    this.scheduler.cancelTag('buzz');
    this.scheduler.cancelTag('read');
    this.revealView = { answer: this.cur.clue.answer, correct, playerId, said, delta };
    this.phase = 'reveal';
    this.deadline = this.now + TIMING.revealMs;
    this.scheduler.after('next', TIMING.revealMs, () => this.afterReveal());
    this.deps.onChange();
  }

  private afterReveal(): void {
    if (this.phase !== 'reveal') return;
    this.scheduler.cancelTag('next');
    if (this.roundClues().every((c) => this.used.has(c.id))) return this.endRound();
    this.toBoard();
  }

  private endRound(): void {
    this.roundIdx++;
    if (this.roundIdx < Math.min(this.room.settings.rounds, this.board!.rounds.length)) {
      // The player in last place chooses first in the next round.
      const players = this.room.connectedPlayers().sort((a, b) => this.score(a.id) - this.score(b.id));
      if (players[0]) this.control = players[0].id;
      return this.startRound();
    }
    this.startFinal();
  }

  /** Owner/host can skip a wait: the reveal timer or the final reveal. */
  advance(): void {
    if (this.phase === 'reveal') return this.afterReveal();
    if (this.phase === 'final_reveal') return this.gameOver();
    throw new GameError('Nothing to skip');
  }

  // ---------- Wagers ----------

  /** Daily Double wager, or the secret wager in the final. */
  wager(playerId: string, amount: number): void {
    if (this.phase === 'final_wager') return this.finalWager(playerId, amount);
    if (this.phase !== 'wager' || !this.cur) throw new GameError('No wager needed right now');
    if (playerId !== this.control) throw new GameError('Only the player in control wagers');
    this.scheduler.cancelTag('wager');
    const max = this.wagerMax ?? MIN_WAGER;
    this.cur.value = Math.min(max, Math.max(MIN_WAGER, Math.floor(amount)));
    this.startAnswer(playerId);
  }

  // ---------- Final ----------

  private startFinal(): void {
    this.finalists = this.room.players.filter((p) => this.score(p.id) > 0 && p.isConnected).map((p) => p.id);
    if (this.finalists.length === 0) return this.gameOver();
    this.finalWagers.clear();
    this.finalAnswers.clear();
    this.finalResults = null;
    this.cur = null;
    this.revealView = null;
    this.phase = 'final_wager';
    this.deadline = this.now + TIMING.finalWagerMs;
    this.scheduler.after('final', TIMING.finalWagerMs, () => this.startFinalAnswer());
    this.deps.onChange();
  }

  private finalWager(playerId: string, amount: number): void {
    if (!this.finalists.includes(playerId)) throw new GameError('Only players with points play the final');
    if (this.finalWagers.has(playerId)) throw new GameError('You already wagered');
    const score = this.score(playerId);
    this.finalWagers.set(playerId, Math.min(score, Math.max(0, Math.floor(amount))));
    if (this.finalists.every((id) => this.finalWagers.has(id))) return this.startFinalAnswer();
    this.deps.onChange();
  }

  private startFinalAnswer(): void {
    if (this.phase !== 'final_wager') return;
    for (const id of this.finalists) if (!this.finalWagers.has(id)) this.finalWagers.set(id, 0);
    this.phase = 'final_answer';
    this.deadline = this.now + TIMING.finalAnswerMs;
    this.scheduler.after('final', TIMING.finalAnswerMs, () => this.resolveFinal());
    this.deps.onChange();
  }

  private finalAnswer(playerId: string, text: string): void {
    if (!this.finalists.includes(playerId)) throw new GameError('Only players with points play the final');
    if (this.finalAnswers.has(playerId)) throw new GameError('You already answered');
    this.finalAnswers.set(playerId, text.replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, 80));
    if (this.finalists.every((id) => this.finalAnswers.has(id))) return this.resolveFinal();
    this.deps.onChange();
  }

  private resolveFinal(): void {
    if (this.phase !== 'final_answer') return;
    this.scheduler.cancelTag('final');
    const f = this.board!.final;
    this.finalResults = this.finalists.map((id) => {
      const p = this.room.getPlayer(id)!;
      const wager = this.finalWagers.get(id) ?? 0;
      const answer = this.finalAnswers.get(id) ?? '';
      const correct = isCorrect(answer, f.answer, f.accept);
      const scoreAfter = this.addScore(p.id, correct ? wager : -wager);
      return { playerId: id, wager, answer, correct, scoreAfter };
    });
    this.phase = 'final_reveal';
    this.deadline = this.now + TIMING.finalRevealMs;
    this.scheduler.after('next', TIMING.finalRevealMs, () => this.gameOver());
    this.deps.onChange();
  }

  private gameOver(): void {
    this.scheduler.cancelAll();
    this.phase = 'game_over';
    this.deadline = null;
    this.deps.onChange();
  }

  playAgain(): void {
    if (this.phase !== 'game_over') throw new GameError('The game is not over yet');
    this.scheduler.cancelAll();
    this.scores.clear();
    this.board = null;
    this.cur = null;
    this.revealView = null;
    this.finalResults = null;
    this.phase = 'lobby';
    this.deadline = null;
    this.deps.onChange();
  }

  /** Call when someone connects or drops. */
  onConnectionChange(): void {
    if (this.phase === 'board') this.ensureControl();
    if (this.phase === 'final_wager' && this.finalists.every((id) => this.finalWagers.has(id) || !this.room.getPlayer(id)?.isConnected)) this.startFinalAnswer();
  }

  /** Before the first clue, anyone who leaves is dropped from the room (party-kit decides when). */
  isOpenLobby(): boolean {
    return this.phase === 'lobby';
  }

  dispose(): void {
    this.scheduler.cancelAll();
  }

  // ---------- State for clients ----------

  private boardView(): BoardView | null {
    if (!this.board || this.phase === 'lobby' || this.phase.startsWith('final') || this.phase === 'game_over') return null;
    const mult = this.roundIdx + 1;
    return {
      round: this.roundIdx + 1,
      roundCount: Math.min(this.room.settings.rounds, this.board.rounds.length),
      categories: this.board.rounds[this.roundIdx].categories.map((c) => ({
        id: c.id,
        title: c.title,
        clues: c.clues.map((x) => ({ id: x.id, value: x.value * mult, used: this.used.has(x.id) }))
      }))
    };
  }

  private clueView(): ClueView | null {
    if (!this.cur) return null;
    const textVisible = this.phase !== 'wager';
    return { id: this.cur.clue.id, category: this.cur.category, value: this.cur.value, dailyDouble: this.cur.dailyDouble, text: textVisible ? this.cur.clue.clue : null };
  }

  private finalView(): FinalView | null {
    if (!this.board || !this.phase.startsWith('final')) return null;
    const f = this.board.final;
    return {
      category: f.category,
      clue: this.phase === 'final_wager' ? null : f.clue,
      finalists: this.finalists,
      wagered: [...this.finalWagers.keys()],
      answered: [...this.finalAnswers.keys()],
      results: this.finalResults,
      correctAnswer: this.finalResults ? f.answer : null
    };
  }

  getState(): RoomState {
    return {
      code: this.room.code,
      phase: this.phase,
      players: this.room.players.map((p) => ({ ...this.room.publicPlayer(p), score: this.score(p.id) })),
      settings: this.room.settings,
      now: this.now,
      deadline: this.deadline,
      board: this.boardView(),
      controlPlayerId: this.control,
      clue: this.clueView(),
      buzzerId: this.phase === 'answer' ? this.buzzer : null,
      excludedIds: [...this.excluded],
      lastWrong: this.lastWrong,
      reveal: this.phase === 'reveal' ? this.revealView : null,
      wagerMax: this.phase === 'wager' ? this.wagerMax : null,
      final: this.finalView()
    };
  }
}
