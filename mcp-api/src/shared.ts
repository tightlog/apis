import type { JsonValue } from '@tightlog/common/json';
import type { RouteKey } from '@tightlog/common/route';
import type { ToolTextResult } from './validation/tool-results';

export {
  coachContextInput,
  toolArgumentSchema,
  toolArgumentsSchema,
  toolParameterSchema,
  toolPropertiesSchema,
} from './validation/tool-inputs';
export type { ToolArgs, ToolParameterSchema } from './validation/tool-inputs';
export {
  CURRENT_CONDITIONS_UNITS,
  currentConditionsResult,
  FORECAST_UNITS,
  toolTextResultSchema,
} from './validation/tool-results';
export type {
  CurrentConditionsResult,
  ToolTextResult,
} from './validation/tool-results';

export const MCP_SECRET_HEADER = 'x-mcp-secret';

export const mcpRoutes = {
  call: 'POST /mcp',
  stream: 'GET /mcp',
  close: 'DELETE /mcp',
} as const satisfies Record<string, RouteKey>;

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

interface ToolUnavailable {
  available: false;
  reason?: string;
}

export function unavailable(reason?: string): ToolUnavailable {
  return reason === undefined
    ? { available: false }
    : { available: false, reason };
}

export function isUnavailable<Result extends object>(
  result: Result,
): result is Result & ToolUnavailable {
  return 'available' in result && result.available === false;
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
