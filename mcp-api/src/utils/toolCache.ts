import { isUnavailable } from './unavailable';

const TTL_SECONDS = 10 * 60;

export type ToolInput = Record<string, number>;

function cacheKey(name: string, input: ToolInput): Request {
  const params = new URLSearchParams(
    Object.keys(input)
      .sort()
      .map(key => [key, String(input[key])]),
  );
  return new Request(
    `https://mcp-tool-cache.internal/${name}?${params.toString()}`,
  );
}

export async function cachedTool<
  Input extends ToolInput,
  Output extends object,
>(
  name: string,
  input: Input,
  run: (input: Input) => Output | Promise<Output>,
): Promise<Output> {
  const cache = caches.default;
  const key = cacheKey(name, input);
  const hit = await cache.match(key);
  if (hit) {
    return hit.json<Output>();
  }

  const result = await run(input);
  if (isUnavailable(result)) {
    return result;
  }

  await cache.put(
    key,
    Response.json(result, {
      headers: { 'cache-control': `max-age=${TTL_SECONDS}` },
    }),
  );
  return result;
}
