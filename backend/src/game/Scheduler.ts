/**
 * Timers that can be frozen and resumed. When the hot seat's phone drops, the question clock is
 * frozen. Timers scheduled with pausable=false (the disconnect grace timer) keep running.
 */
export interface Clock {
  now(): number;
  setTimer(ms: number, fn: () => void): () => void;
}

interface Task {
  tag: string;
  pausable: boolean;
  fn: () => void;
  dueAt: number;
  /** Remaining ms while not armed (frozen). */
  remaining: number;
  cancel: (() => void) | null;
}

export class Scheduler {
  private tasks = new Set<Task>();
  private frozen = false;

  constructor(private readonly clock: Clock) {}

  get isFrozen(): boolean {
    return this.frozen;
  }

  /** Runs fn after ms. Replaces any existing task with the same tag. */
  after(tag: string, ms: number, fn: () => void, pausable = true): void {
    this.cancelTag(tag);
    const task: Task = { tag, pausable, fn, dueAt: 0, remaining: ms, cancel: null };
    this.tasks.add(task);
    if (!(pausable && this.frozen)) this.arm(task, ms);
  }

  cancelTag(tag: string): void {
    for (const task of [...this.tasks]) {
      if (task.tag === tag) this.drop(task);
    }
  }

  cancelAll(): void {
    for (const task of [...this.tasks]) this.drop(task);
  }

  /** Milliseconds left on the first task with this tag, or null if there is none. */
  remainingOf(tag: string): number | null {
    for (const task of this.tasks) {
      if (task.tag !== tag) continue;
      return task.cancel ? Math.max(0, task.dueAt - this.clock.now()) : task.remaining;
    }
    return null;
  }

  freeze(): void {
    if (this.frozen) return;
    this.frozen = true;
    for (const task of this.tasks) {
      if (!task.pausable || !task.cancel) continue;
      task.remaining = Math.max(0, task.dueAt - this.clock.now());
      task.cancel();
      task.cancel = null;
    }
  }

  thaw(): void {
    if (!this.frozen) return;
    this.frozen = false;
    for (const task of this.tasks) {
      if (task.pausable && !task.cancel) this.arm(task, task.remaining);
    }
  }

  private arm(task: Task, ms: number): void {
    task.dueAt = this.clock.now() + ms;
    task.cancel = this.clock.setTimer(ms, () => {
      task.cancel = null;
      this.tasks.delete(task);
      task.fn();
    });
  }

  private drop(task: Task): void {
    task.cancel?.();
    task.cancel = null;
    this.tasks.delete(task);
  }
}
