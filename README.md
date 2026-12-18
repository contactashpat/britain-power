# britain-power

A live view of Britain's electricity: what is generating it, what is flowing over the undersea links, what it costs and how clean it is. Built as a set of small services that talk over a message bus.

## Run it

Needs Node 22.18 or newer (the services run TypeScript directly, with no build step), pnpm and Docker.

```sh
pnpm install
pnpm infra:up     # NATS and Postgres
pnpm dev          # every service and the page, restarting on change
```

Then open http://localhost:3000. On first start the ingestor fetches the last 24 hours.

`pnpm events:tail` prints every event on the bus. `pnpm typecheck` and `pnpm test` check the code. `pnpm infra:down` stops the infrastructure; add `-v` to also delete its data.

## How data flows

```
Elexon ──poll──▶ ingest-generation ──generation.updated──▶ NATS JetStream
Elexon, NESO ──▶ ingest-market ─────market.*.updated────▶      │
                                                               │
                                              recorder ◀───────┘
                                                 │ writes
                                              Postgres
                                                 │ reads
                         page ◀── web server ◀── api
```

| Path | What it does |
|---|---|
| `services/ingest-generation` | Polls Elexon's fuel-mix feed, translates its codes into our own, publishes `generation.updated`. Resumes from the last reading on the bus. |
| `services/ingest-market` | Polls Elexon's wholesale price and NESO's carbon intensity, publishes `market.price.updated` and `market.carbon.updated`. |
| `services/recorder` | Consumes events and writes them to Postgres. Owns the schema (`migrations/`). |
| `services/api` | Read-only HTTP API on port 4000: `/v1/generation/latest`, `/v1/generation/history`, `/v1/market/latest`, `/v1/market/history` (history takes `?hours=`, default 24). |
| `apps/web` | TanStack Start page on port 3000. Its server calls the API; the browser never does. The map outline is generated ahead of time by `pnpm --filter @britain-power/web build:map`. |
| `packages/events` | The bus contract: every event's name, subject and schema. |
| `packages/api-contract` | The HTTP contract between `api` and `web`. |
| `packages/service-kit` | What every service does the same way: connect, heartbeat, publish, consume, shut down cleanly. |
| `docker-compose.yml` | NATS (4222, monitoring on 8222) and Postgres with TimescaleDB (5432). |

## Events

Every message uses one envelope: `id`, `type`, `source`, `time`, `data`, published on the subject `power.<type>`. Define an event with `defineEvent` in `packages/events` and publish it with `ctx.publish`; the data is validated on the way out.

Events marked `durable` are stored in the `POWER_EVENTS` stream for seven days, so a service that was down receives what it missed. Delivery is at least once, so consumers must tolerate seeing an event twice: the recorder does this with a primary key and an upsert.
