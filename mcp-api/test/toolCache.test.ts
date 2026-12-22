import { afterEach, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { cachedTool } from '../src/tools/cache';
import { coordinatesInput } from '../src/validation/tool-inputs';

function memoryCache() {
  const entries = new Map<string, Response>();
  return {
    match: (request: Request) =>
      Promise.resolve(entries.get(request.url)?.clone()),
    put: (request: Request, response: Response) => {
      entries.set(request.url, response);
      return Promise.resolve();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cachedTool', () => {
  test('a second call with the same rounded input', async () => {
    vi.stubGlobal('caches', { default: memoryCache() });
    const seen: unknown[] = [];
    const run = (input: { latitude: number; longitude: number }) => {
      seen.push(input);
      return Promise.resolve({ level: 1.2 });
    };
    const input = z
      .object(coordinatesInput)
      .parse({ latitude: 51.50712, longitude: -0.12756 });

    const results = [
      await cachedTool('get_river_level', input, run),
      await cachedTool(
        'get_river_level',
        z
          .object(coordinatesInput)
          .parse({ latitude: 51.5089, longitude: -0.1314 }),
        run,
      ),
    ];

    expect(results).toEqual([{ level: 1.2 }, { level: 1.2 }]);

    expect(seen).toEqual([{ latitude: 51.51, longitude: -0.13 }]);
  });

  test('calls that differ by tool name or by one input', async () => {
    vi.stubGlobal('caches', { default: memoryCache() });
    let runs = 0;
    const run = () => {
      runs += 1;
      return Promise.resolve({ ok: true });
    };
    const calls = () => [
      cachedTool('get_tides', { latitude: 50, longitude: 1 }, run),
      cachedTool('get_marine_conditions', { latitude: 50, longitude: 1 }, run),
      cachedTool(
        'get_hourly_forecast',
        { latitude: 50, longitude: 1, dayOffset: 0 },
        run,
      ),
      cachedTool(
        'get_hourly_forecast',
        { latitude: 50, longitude: 1, dayOffset: 1 },
        run,
      ),
    ];

    for (const call of calls()) {
      await call;
    }

    for (const call of calls()) {
      await call;
    }

    expect(runs).toBe(4);
  });

  test('a result that is not available', async () => {
    vi.stubGlobal('caches', { default: memoryCache() });
    const results = [{ available: false }, { available: true, level: 1.2 }];
    const run = () => Promise.resolve(results.shift());

    const first = await cachedTool(
      'get_river_level',
      { latitude: 50, longitude: 1 },
      run,
    );
    const second = await cachedTool(
      'get_river_level',
      { latitude: 50, longitude: 1 },
      run,
    );

    expect(first).toEqual({ available: false });

    expect(second).toEqual({ available: true, level: 1.2 });
  });
});
