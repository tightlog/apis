import type { z } from 'zod';
import { environmentAgencyApi } from '../../clients/environment-agency-api';

export async function getEa<Item>(
  url: string,
  schema: z.ZodType<Item[]>,
): Promise<Item[]> {
  return (await environmentAgencyApi.get(url, { schema, nullOn: [404] })) ?? [];
}
