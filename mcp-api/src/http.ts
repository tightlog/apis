import type { JsonValue } from '@tightlog/worker-utils/http/json';
import { WMO_GROUP_NAMES } from '@tightlog/conditions/wmo';
import { z } from 'zod';

export const MCP_SECRET_HEADER = 'x-mcp-secret';

export const COACH_TOOL_NAMES = [
  'get_solunar',
  'get_current_conditions',
  'get_hourly_forecast',
  'get_weather_forecast',
  'get_tides',
  'get_marine_conditions',
  'get_river_level',
] as const;

export type CoachToolName = (typeof COACH_TOOL_NAMES)[number];

export function isCoachToolName(name: string): name is CoachToolName {
  return COACH_TOOL_NAMES.some(tool => tool === name);
}

function toGrid(degrees: number): number {
  return Number(degrees.toFixed(2));
}

export const coachContextInput = {
  latitude: z.number().min(-90).max(90).overwrite(toGrid),
  longitude: z.number().min(-180).max(180).overwrite(toGrid),
  utcOffsetMinutes: z.number().int().min(-720).max(840),
};

export interface ToolParameterSchema {
  type: 'number' | 'integer';
  description?: string;
  minimum?: number;
  maximum?: number;
  default?: number;
}

export interface ToolTextResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}

export function toolResult<Output>(value: Output) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value) }],
  } satisfies ToolTextResult;
}

export function toolResultValue(result: ToolTextResult): JsonValue {
  const text = result.content
    .flatMap(part => (part.type === 'text' && part.text ? [part.text] : []))
    .join('');
  if (result.isError) {
    return { error: text || 'tool failed' };
  }

  // SAFETY: toolResult is the only writer and it serializes JSON.
  return JSON.parse(text) as JsonValue;
}

const conditionsReading = z.number().nullable().catch(null);

export const currentConditionsResult = z.discriminatedUnion('available', [
  z.object({ available: z.literal(false) }),
  z.looseObject({
    available: z.literal(true),
    weather: z.enum(WMO_GROUP_NAMES).nullable().catch(null),
    temperature: conditionsReading,
    feelsLike: conditionsReading,
    wind: conditionsReading,
    gusts: conditionsReading,
    windFromDegrees: conditionsReading,
    pressure: conditionsReading,
    rainLastHour: conditionsReading,
  }),
]);

export type CurrentConditionsResult = z.input<typeof currentConditionsResult>;
