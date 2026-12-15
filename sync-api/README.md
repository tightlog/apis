# tightlog-sync-api

Cloudflare Worker that syncs a local-first fishing logbook to [Turso](https://turso.tech) (libsql) for [tightlog.com](https://tightlog.com).

The public mirror of the sync Worker is a read-only source snapshot. It does not include the shared `@tightlog/*` packages, so the code does not build there. Deploy hostnames, Cloudflare resource ids, and operator runbooks stay in the private monorepo.

## What it does

- Registers a device by key hash and syncs logbook rows (push / pull)
- Stores catch media in R2
- Optional [Clerk](https://clerk.com) account link
- Optional [RevenueCat](https://www.revenuecat.com) check for purchase-based restore
- [Apple App Attest](https://developer.apple.com/documentation/devicecheck/establishing_your_app_s_integrity) on the gated adopt-purchase route when `APP_ATTEST_ENV=production`

## Requirements

- [Bun](https://bun.sh)
- A Turso database
- Optional: Clerk secret (and JWT key) for the account link
- Optional: RevenueCat secret key for purchase-based restore
- Optional: Apple Team ID and App Attest bundle ids for production attest

## App Attest root CA

Attestation checks use the private `@tightlog/app-attest` package, which the public mirror does not include. That package verifies against Apple's App Attestation Root CA:

https://www.apple.com/certificateauthority/Apple_App_Attestation_Root_CA.pem

## Getting started

```sh
bun install
cp .dev.vars.example .dev.vars
```

Fill in `.dev.vars`, then apply the schema:

```sh
TURSO_DATABASE_URL=libsql://<your-database>.turso.io TURSO_AUTH_TOKEN=<token> bun run migrate
```

Start the Worker locally (staging env in `wrangler.jsonc`):

```sh
bun run dev
```

`wrangler.jsonc` uses placeholders for rate-limit namespace ids and the R2 bucket name. Point those at your own Cloudflare resources before you deploy.

Staging sets `APP_ATTEST_ENV=development`, so local and simulator clients can call without assertions. Production requires attest on the gated routes.

## API docs

- `GET /openapi.json` is the OpenAPI 3.1 document.
- `GET /docs` is a [Scalar](https://scalar.com) page that reads it.

Both need HTTP Basic auth. `DOCS_BASIC_AUTH` holds the `user:password` pair; without it both routes return 404. The responses are `no-store` and `noindex`. `worker.config.ts` declares it, and the deploy uploads it. Do not set it by hand.

The hostnames are not in this repository.

`src/routes.ts` is the route table. Each route gives its gate, its body spec and its summary, and the Worker builds the OpenAPI document from that table.

Locally: `DOCS_BASIC_AUTH=dev:dev` in `.dev.vars`, `bun dev`, then open `/docs`.

## Checks

```sh
bun run test
bun run ts:check
bun run lint
```
