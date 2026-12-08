import { describe, expect, it } from 'vitest';
import { isCorrect, normalizeAnswer } from '../game/boards';

describe('answer judging', () => {
  it('ignores case, accents, articles and "what is"', () => {
    expect(normalizeAnswer('What is The Moon?')).toBe('moon');
    expect(isCorrect('moon', 'The Moon')).toBe(true);
    expect(isCorrect('Armstrong', 'Neil Armstrong', ['armstrong'])).toBe(true);
    expect(isCorrect('', 'Mars')).toBe(false);
    expect(isCorrect('Venus', 'Mars')).toBe(false);
  });
});
