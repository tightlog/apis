# mcp-api

Cloudflare Worker that serves the coach's conditions tools over the
[Model Context Protocol](https://modelcontextprotocol.io) (MCP). The cloud
coach chat in `apps/ai-api` is the MCP client.

## Tools

| Tool                     | Input                                      | Source                       |
| ------------------------ | ------------------------------------------ | ---------------------------- |
| `get_solunar`            | `utcOffsetMinutes`, `days` (1-7)           | `packages/solunar`           |
| `get_current_conditions` | `latitude`, `longitude`                    | Open-Meteo forecast          |
| `get_hourly_forecast`    | `latitude`, `longitude`, `dayOffset` (0-6) | Open-Meteo forecast          |
| `get_weather_forecast`   | `latitude`, `longitude`, `days` (1-7)      | Open-Meteo forecast          |
| `get_tides`              | `latitude`, `longitude`                    | Open-Meteo marine            |
| `get_marine_conditions`  | `latitude`, `longitude`                    | Open-Meteo marine            |
| `get_river_level`        | `latitude`, `longitude`                    | Environment Agency (England) |

Each tool returns one text part that holds JSON. The tools read no personal
data. The logbook is end-to-end encrypted, so a server cannot read catches.

`get_solunar` imports `@tightlog/solunar`, the same package the app uses, so
the coach and the app show the same bite windows. That package must stay free
of imports.

## How the AI Worker calls it

```
app (cloud chat)  ── POST /api/coach-chat  ──▶ ai-api ── MCP ──▶ mcp-api /mcp
app (Apple model) ── POST /api/coach-tools ──▶ ai-api ── MCP ──▶ mcp-api /mcp
```

1. The app sends `context` with the coach chat: the coordinates on a 0.01
   degree grid and the device UTC offset.
2. `ai-api` connects to this Worker, lists the tools and gives them to Gemini
   as function declarations. It removes `latitude`, `longitude` and
   `utcOffsetMinutes` from each schema and fills them from `context`. The
   model never sees the coordinates.
3. A tool whose hidden input is not in `context` is not offered.
4. Gemini can call tools for 2 rounds. The third call forbids tool calls, so
   one chat message costs at most 3 flash-lite calls.
5. If this Worker is down, the chat continues without tools.

The on-device Apple model uses the same tools through
`POST /api/coach-tools` on `ai-api`:

- `{ context }` returns the function declarations.
- `{ context, call: { name, arguments } }` runs one tool and returns
  `{ result }`.

`apps/app/src/services/coach/coach-tools.ts` turns the declarations into AI SDK tools.
The route checks the attestation. It uses its own daily quota
(`FREE_ROUTE_QUOTA`), not the paid quota, because it calls no paid model.

## Access

The Worker has no route and `workers_dev` is `false`, so it has no public URL.
Only the `MCP` service binding on `ai-api` reaches it. `ai-api` checks App
Attest and the API secret before it calls a tool.

`/mcp` also has its own gate:

- Each request must send the `x-mcp-secret` header with the value of the
  `MCP_SECRET` secret. `ai-api` holds the same secret and sends the header.
  A request without the correct value gets 401. If `MCP_SECRET` is not set,
  every request gets 401.
- `MCP_RATE_LIMITER` allows 300 requests a minute for all callers together.
  This keeps a loop of calls from using all of the Open-Meteo and Environment
  Agency quota. A request over the limit gets 429.

`MCP_SECRET` must have the same value on `mcp-api` and `ai-api`. If the two
Workers have different values, the coach chat continues without tools.

The transport is stateless: each request builds a new server, so no session
has to live across isolates.

## API docs

- `GET /openapi.json` is the OpenAPI 3.1 document.
- `GET /docs` is a [Scalar](https://scalar.com) page that reads it.

Both need HTTP Basic auth. `DOCS_BASIC_AUTH` holds the `user:password` pair; without it both routes return 404. The responses are `no-store` and `noindex`. `worker.config.ts` declares it, and the deploy uploads it. Do not set it by hand.

`src/routes.ts` is the route table. Each `endpoint` gives its summary in `docs`, and its gate gives its security. `createApi` from `@tightlog/worker-utils/api` builds the document from the table, so a new route is in the document when it is in the table.

The Worker has no public URL, so `bun dev` is the only way in: `DOCS_BASIC_AUTH=dev:dev` in `.dev.vars`, then open `/docs`.

## Commands

```sh
bun dev
bun run test
bun run ts:check
bun run lint
```

## Deploy

Deploy this Worker before `ai-api`, because the binding must resolve.

```sh
bun run deploy:staging
bun run deploy:production
```

From the repo root, `bun run deploy` deploys `mcp` before `ai`. CI:
`.github/workflows/deploy-mcp-api.yml` deploys staging on a push to `main`
that touches `apps/mcp-api/**`. Production is a manual workflow_dispatch.
