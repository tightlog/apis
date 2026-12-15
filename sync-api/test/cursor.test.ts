import { describe, expect, test } from 'vitest';
import { pullCursor } from '../src/rows/cursor';

describe('pullCursor', () => {
  test('no param', () => {
    expect(pullCursor(null)).toEqual(0);
  });

  test('a positive whole number', () => {
    expect(pullCursor('15')).toEqual(15);
  });

  test('a fraction', () => {
    expect(pullCursor('1.9')).toEqual(1);
  });

  test('zero', () => {
    expect(pullCursor('0')).toEqual(0);
  });

  test('a negative number', () => {
    expect(pullCursor('-3')).toEqual(0);
  });

  test('text', () => {
    expect(pullCursor('abc')).toEqual(0);
  });

  test('an empty param', () => {
    expect(pullCursor('')).toEqual(0);
  });

  test('infinity', () => {
    expect(pullCursor('Infinity')).toEqual(0);
  });
});
