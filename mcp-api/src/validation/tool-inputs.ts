import { z } from 'zod';

function toGrid(degrees: number): number {
  return Number(degrees.toFixed(2));
}

export type ToolInputSchema = Record<
  string,
  z.ZodNumber | z.ZodDefault<z.ZodNumber>
>;

export type ToolArguments<Input extends ToolInputSchema> = {
  [Key in keyof Input]: z.output<Input[Key]>;
};

export const coachContextInput = {
  latitude: z.number().min(-90).max(90).overwrite(toGrid),
  longitude: z.number().min(-180).max(180).overwrite(toGrid),
  utcOffsetMinutes: z.number().int().min(-720).max(840),
} satisfies ToolInputSchema;

export const coordinatesInput = {
  latitude: coachContextInput.latitude,
  longitude: coachContextInput.longitude,
} satisfies ToolInputSchema;

export type Coordinates = ToolArguments<typeof coordinatesInput>;

export const solunarInput = {
  utcOffsetMinutes: coachContextInput.utcOffsetMinutes,
  days: z.number().int().min(1).max(7).default(1),
} satisfies ToolInputSchema;

export type SolunarInput = ToolArguments<typeof solunarInput>;

export const dailyForecastInput = {
  ...coordinatesInput,
  days: z.number().int().min(1).max(7).default(3),
} satisfies ToolInputSchema;

export type DailyForecastInput = ToolArguments<typeof dailyForecastInput>;

export const hourlyForecastInput = {
  ...coordinatesInput,
  dayOffset: z
    .number()
    .int()
    .min(0)
    .max(6)
    .default(0)
    .describe('0 is today, 1 is tomorrow.'),
} satisfies ToolInputSchema;

export type HourlyForecastInput = ToolArguments<typeof hourlyForecastInput>;

export const toolParameterSchema = z.object({
  type: z.enum(['number', 'integer']),
  description: z.string().optional(),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  default: z.number().optional(),
});

export type ToolParameterSchema = z.infer<typeof toolParameterSchema>;

export const toolPropertiesSchema = z.record(z.string(), toolParameterSchema);

export const toolArgumentSchema = z.union([
  z.number(),
  z.string(),
  z.boolean(),
]);

export const toolArgumentsSchema = z.record(z.string(), toolArgumentSchema);

export type ToolArgs = z.infer<typeof toolArgumentsSchema>;
