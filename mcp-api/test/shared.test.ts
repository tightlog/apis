import { describe, expect, test } from 'vitest';
import { toolResult, toolResultValue } from '../src/shared';

describe('tool results', () => {
  test('a tool result round-trips through one text part', () => {
    expect(toolResultValue(toolResult({ available: false }))).toEqual({
      available: false,
    });
  });

  test('an error result becomes an error object', () => {
    expect(
      toolResultValue({
        content: [{ type: 'text', text: 'no sea nearby' }],
        isError: true,
      }),
    ).toEqual({ error: 'no sea nearby' });

    expect(toolResultValue({ content: [], isError: true })).toEqual({
      error: 'tool failed',
    });
  });
});
