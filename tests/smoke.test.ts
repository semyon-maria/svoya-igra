import { describe, expect, it } from 'vitest';
import { normalizeAnswer } from '../shared/text';

describe('normalizeAnswer', () => {
  it('нормализует регистр, пробелы и букву ё', () => {
    expect(normalizeAnswer('  Ёлка   Масквичка ')).toBe('елка масквичка');
  });
});
