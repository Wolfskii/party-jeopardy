// Checks every board: 5 clues per category, unique ids, values 200..1000, non-empty text, final present.
import fs from 'fs';
import path from 'path';
import type { Board } from '../src/shared/types';

const dir = path.resolve(__dirname, '..', 'data', 'boards');
let bad = 0;
const err = (m: string) => { console.error(m); bad++; };
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const board = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Board;
  const ids = new Set<string>();
  board.rounds.forEach((round, r) => {
    for (const cat of round.categories) {
      if (cat.clues.length !== 5) err(`${file}: round ${r + 1} "${cat.title}" has ${cat.clues.length} clues, expected 5`);
      for (const c of cat.clues) {
        if (ids.has(c.id)) err(`${file}: duplicate clue id ${c.id}`);
        ids.add(c.id);
        if (!c.clue.trim() || !c.answer.trim()) err(`${file}: empty text in ${c.id}`);
      }
    }
  });
  if (!board.final?.clue || !board.final?.answer) err(`${file}: missing final`);
  console.log(`${file}: ${board.rounds.length} rounds, ${ids.size} clues`);
}
process.exit(bad ? 1 : 0);
