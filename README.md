# tightlog APIs

Open source Cloudflare Workers that power [tightlog.com](https://tightlog.com).

This repository is a read-only source mirror. Each directory holds the source,
tests, migrations and `wrangler.jsonc` of one Worker. The directories are
snapshots of a private monorepo, so the git history is squashed on each sync.

The Workers import shared `@tightlog/*` packages. These packages are private,
and this repository does not include them. The `package.json` of each Worker
lists only its public dependencies. Thus the code does not build or run here.
Use it to read how the Workers operate.

| Directory              | Worker                                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [`sync-api`](sync-api) | Syncs the private, end-to-end encrypted logbook to Turso.                                                              |
| [`mcp-api`](mcp-api)   | Serves the coach's conditions tools (solunar, weather, tides, sea state, river level) over the Model Context Protocol. |

## What is not here

The snapshot ships only the source of each Worker. The shared `@tightlog/*`
packages, Terraform, operator scripts, lint and TypeScript configs, and deploy
tooling stay in the private monorepo. Deploy-time secrets are never committed.
The bundle ids, hostnames and resource names are removed from the Worker
config.

### Other services

Tightlog runs more than the two services mirrored here. None of these are in
this repo, and all are private:

| Service                | Role                                              |
| ---------------------- | ------------------------------------------------- |
| `ai-api`               | Proxies Gemini for the coach chat and images.     |
| `push-api`             | Device registry and OneSignal fan-out.            |
| `social-api`           | The shared-catches feed and its moderation.       |
| `tail-notify`          | Forwards Worker exceptions to chat.               |
| `metrics-exporter`     | Pushes Worker analytics to Grafana Cloud.         |
| `marketing-website`    | The public site, tightlog.com.                    |
| `mail-dashboard`       | Operator inbox for support mail.                  |
| `moderation-dashboard` | Operator queue for feed reports and takedowns.    |
| `admin-dashboard`      | Internal admin dashboard.                         |
| `push-dashboard`       | Operator view of the push registry and reminders. |
| `uptime-monitor`       | The status page, status.tightlog.com.             |

See the `README.md` in each directory for what the Worker does.
