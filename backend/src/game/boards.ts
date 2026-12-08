import fs from 'fs';
import path from 'path';
import type { Board } from '../shared/types';

export function loadBoard(dataDir: string, id: string): Board {
  const safe = id.replace(/[^a-z0-9_-]/gi, '');
  const file = path.join(dataDir, 'boards', `${safe}.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Board;
}

export function listBoards(dataDir: string): { id: string; title: string }[] {
  const dir = path.join(dataDir, 'boards');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
    const b = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Board;
    return { id: b.id, title: b.title };
  });
}

/** Lowercase, strip accents/punctuation/leading articles: used for auto-judging typed answers. */
export function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(the|a|an|what is|who is|what are|who are)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isCorrect(given: string, answer: string, accept: string[] = []): boolean {
  const g = normalizeAnswer(given);
  if (!g) return false;
  return [answer, ...accept].some((a) => normalizeAnswer(a) === g);
}
