import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { COACH_TOOL_NAMES, toolResult } from '../shared';
import type { CoachToolName } from '../shared';
import environmentAgencyService from '../services/environment-agency/environment-agency-service';
import openMeteoService from '../services/open-meteo/open-meteo-service';
import { solunar } from './solunar';
import { cachedTool } from './cache';
import {
  coordinatesInput,
  dailyForecastInput,
  hourlyForecastInput,
  solunarInput,
} from '../validation/tool-inputs';
import type { ToolArguments, ToolInputSchema } from '../validation/tool-inputs';
import {
  currentConditionsResult,
  dailyForecastResult,
  hourlyForecastResult,
  marineConditionsResult,
  riverLevelResult,
  solunarResult,
  tidesResult,
} from '../validation/tool-results';
import type { z } from 'zod';

interface CoachTool {
  inputSchema: ToolInputSchema;
  register: (server: McpServer, name: CoachToolName) => void;
}

interface ToolConfig<
  Input extends ToolInputSchema,
  Result extends z.ZodType<unknown, object>,
> {
  description: string;
  inputSchema: Input;
  result: Result;
  run: (
    input: ToolArguments<Input>,
  ) => z.input<Result> | Promise<z.input<Result>>;
  openWorld?: boolean;
  cache?: boolean;
}

function tool<
  Input extends ToolInputSchema,
  Result extends z.ZodType<unknown, object>,
>({
  description,
  inputSchema,
  run,
  openWorld = true,
  cache = true,
}: ToolConfig<Input, Result>): CoachTool {
  const schema: ToolInputSchema = inputSchema;
  return {
    inputSchema: schema,
    register: (server, name) => {
      server.registerTool(
        name,
        {
          description,
          inputSchema: schema,
          annotations: { readOnlyHint: true, openWorldHint: openWorld },
        },
        async args => {
          // SAFETY: the SDK parses the arguments with inputSchema before it calls the handler.
          const input = args as ToolArguments<Input>;
          return toolResult(
            cache ? await cachedTool(name, input, run) : await run(input),
          );
        },
      );
    },
  };
}

export const coachTools = {
  get_solunar: tool({
    description:
      'Moon phase, solunar rating, the major and minor bite windows for today and the next new and full moon, with an optional rating outlook for the next days.',
    inputSchema: solunarInput,
    result: solunarResult,
    run: solunar,
    openWorld: false,
    cache: false,
  }),

  get_current_conditions: tool({
    description:
      "Weather at the angler's location right now: conditions, temperature, wind, gusts, pressure, cloud and rain in the last hour.",
    inputSchema: coordinatesInput,
    result: currentConditionsResult,
    run: openMeteoService.currentConditions,
  }),

  get_hourly_forecast: tool({
    description:
      "Hour-by-hour forecast for one day at the angler's location: wind, gusts, pressure, cloud, rain chance and temperature. Use it to pick the best hours.",
    inputSchema: hourlyForecastInput,
    result: hourlyForecastResult,
    run: openMeteoService.hourlyForecast,
  }),

  get_weather_forecast: tool({
    description:
      "Daily weather forecast at the angler's location: conditions, temperature, wind, rain chance, sunrise, sunset and the pressure trend.",
    inputSchema: dailyForecastInput,
    result: dailyForecastResult,
    run: openMeteoService.dailyForecast,
  }),

  get_tides: tool({
    description:
      "High and low tide times and heights for the next 48 hours at the angler's location. Says so when there is no sea nearby.",
    inputSchema: coordinatesInput,
    result: tidesResult,
    run: openMeteoService.tides,
  }),

  get_marine_conditions: tool({
    description:
      "Sea state off the angler's location now: wave height, period and direction, swell, sea temperature and the highest wave in the next 24 hours. Says so when there is no sea nearby.",
    inputSchema: coordinatesInput,
    result: marineConditionsResult,
    run: openMeteoService.marineConditions,
  }),

  get_river_level: tool({
    description:
      'Level and trend at the nearest river gauge to the angler. England only (Environment Agency); says so elsewhere.',
    inputSchema: coordinatesInput,
    result: riverLevelResult,
    run: environmentAgencyService.riverLevel,
  }),
} satisfies Record<CoachToolName, CoachTool>;

export function createServer(): McpServer {
  const server = new McpServer({ name: 'tightlog', version: '0.1.0' });
  for (const name of COACH_TOOL_NAMES) {
    coachTools[name].register(server, name);
  }

  return server;
}
