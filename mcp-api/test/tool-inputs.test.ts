import { describe, expect, test } from 'vitest';
import { coachTools } from '../src/tools/server';
import { coachContextInput } from '../src/validation/tool-inputs';

describe('coach tool inputs', () => {
  test('an input named like a coach context value uses the coach context schema, so the coach fills it', () => {
    const contextSchemas = new Map<string, unknown>(
      Object.entries(coachContextInput),
    );
    const mismatched = Object.entries(coachTools).flatMap(([name, tool]) =>
      Object.entries(tool.inputSchema).flatMap(([key, schema]) =>
        contextSchemas.has(key) && contextSchemas.get(key) !== schema
          ? [`${name}.${key}`]
          : [],
      ),
    );

    expect(mismatched).toEqual([]);
  });
});
