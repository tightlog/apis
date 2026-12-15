import { afterEach, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { cachedTool } from '../src/tools/cache';
import { coordinatesInput } from '../src/tools/schema';

function memoryCache() {
  const entries = new Map<string, Response>();
  return {
    entries,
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
    const cache = memoryCache();
    vi.stubGlobal('caches', { default: cache });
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

    expect([...cache.entries.keys()]).toEqual([
      'https://mcp-tool-cache.internal/get_river_level?latitude=51.51&longitude=-0.13',
    ]);
  });

  test('calls that differ by tool name or by one input', async () => {
    const cache = memoryCache();
    vi.stubGlobal('caches', { default: cache });
    const run = () => Promise.resolve({ ok: true });

    await cachedTool('get_tides', { latitude: 50, longitude: 1 }, run);
    await cachedTool(
      'get_marine_conditions',
      { latitude: 50, longitude: 1 },
      run,
    );
    await cachedTool(
      'get_hourly_forecast',
      { latitude: 50, longitude: 1, dayOffset: 0 },
      run,
    );
    await cachedTool(
      'get_hourly_forecast',
      { latitude: 50, longitude: 1, dayOffset: 1 },
      run,
    );

    expect([...cache.entries.keys()]).toEqual([
      'https://mcp-tool-cache.internal/get_tides?latitude=50&longitude=1',
      'https://mcp-tool-cache.internal/get_marine_conditions?latitude=50&longitude=1',
      'https://mcp-tool-cache.internal/get_hourly_forecast?dayOffset=0&latitude=50&longitude=1',
      'https://mcp-tool-cache.internal/get_hourly_forecast?dayOffset=1&latitude=50&longitude=1',
    ]);
  });

  test('a result that is not available', async () => {
    const cache = memoryCache();
    vi.stubGlobal('caches', { default: cache });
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

    expect([...cache.entries.keys()]).toEqual([
      'https://mcp-tool-cache.internal/get_river_level?latitude=50&longitude=1',
    ]);
  });
});
