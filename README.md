# GPT-driven LifeOS

A private personal workspace operated through ChatGPT MCP and React, hosted on the existing OpenAI Site. LifeOS stores structured personal state in D1; Telegram is accessed through an owner-authorized read-only MTProto gateway.

## Entry points

- `/lifeos` — React workspace.
- `/admin` — Telegram access management.
- `/mcp` — existing Telegram and LifeOS tools.
- `/api/lifeos/v1/` — LifeOS HTTP API.

The retired `/lifeos/workspace` route redirects to the main interface. WorkspacePage records and API contracts remain supported; no data is deleted.

## Development

Requires Node.js 24 and the committed npm lockfile.

```sh
npm ci --ignore-scripts
npm test
TELEGRAM_ENABLE_PDF=1 npm run build
npm run test:lifeos:ui:assets
npm run test:runtime
npm run test:lifeos:runtime
npm run test:lifeos:mcp:runtime
npm run test:lifeos:ui:runtime
npm run validate
```

Tests generate UI assets first. The production build generates the Worker, UI assets and deployment migration history in `dist/`. Generated files are not tracked; build before runtime tests or packaging.

## Repository map

| Path | Responsibility |
| --- | --- |
| `lifeos/` | LifeOS schema, persistence, services and MCP |
| `lifeos/ui/` | React frontend and shared layout contracts |
| `service/`, `worker/` | Worker entry, authorization and transport |
| `access/`, `query/`, `mtproto/`, `attachments/` | Read-only Telegram integration |
| `drizzle/`, `migrations/` | Deployment migrations and test fixtures |
| `scripts/` | Build and verification |
| `docs/` | Current notes, decisions and historical documents |

See [development](docs/development/README.md), [deployment](docs/deployment/README.md), [architecture](docs/architecture/README.md) and [historical records](docs/archive/README.md).

Architecture refactor in progress; full validation is deferred until the end. No production deployment or D1 changes are part of repository cleanup.

## Frontend quality

See [frontend quality setup](docs/development/quality.md) before running the new format and lint commands. Tool dependency installation and lockfile update remain pending; do not assume the checks have passed.
