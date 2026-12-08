import { describe, expect, it } from 'vitest';
import { isCorrect, normalizeAnswer } from '../game/boards';
import { Room, JoinError } from '../game/Room';
import { DEFAULT_SETTINGS } from '../shared/constants';

describe('answer judging', () => {
  it('ignores case, accents, articles and "what is"', () => {
    expect(normalizeAnswer('What is The Moon?')).toBe('moon');
    expect(isCorrect('moon', 'The Moon')).toBe(true);
    expect(isCorrect('Armstrong', 'Neil Armstrong', ['armstrong'])).toBe(true);
    expect(isCorrect('', 'Mars')).toBe(false);
    expect(isCorrect('Venus', 'Mars')).toBe(false);
  });
});

describe('Room', () => {
  it('first player becomes owner, duplicate connected names are refused, reconnect by token works', () => {
    const room = new Room('ABCDEF', true, DEFAULT_SETTINGS);
    const a = room.join({ socketId: 's1', name: 'Ann' }).player;
    expect(room.ownerPlayerId).toBe(a.id);
    expect(() => room.join({ socketId: 's2', name: 'ann' })).toThrow(JoinError);
    a.disconnect();
    const again = room.join({ socketId: 's3', name: 'x', playerId: a.id, playerToken: a.token });
    expect(again.reconnected).toBe(true);
  });
});
