import type { z } from 'zod';

export function openMeteoFields(fields: z.ZodObject): string[] {
  return fields.keyof().options.filter(field => field !== 'time');
}
