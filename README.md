# britain-power

A live view of Britain's electricity: what is generating it, what is flowing over the undersea links, and what it costs. Built as a set of small services that talk over a message bus.

## Run it

Needs Node 22.18 or newer (the services run TypeScript directly, with no build step), pnpm and Docker.

```sh
pnpm install
pnpm infra:up                                  # NATS and Postgres
pnpm events:tail                               # terminal 1: print every event on the bus
pnpm --filter @britain-power/ingest-generation dev   # terminal 2: start a service
```

`pnpm typecheck` and `pnpm test` check the code. `pnpm infra:down` stops the infrastructure; add `-v` to also delete its data.

## Layout

| Path | What it is |
|---|---|
| `packages/events` | The contract: every event's name, subject and schema. Services share this and nothing else. |
| `packages/service-kit` | What every service does the same way: connect, heartbeat, shut down cleanly. |
| `services/*` | One folder per service. |
| `scripts/tail-events.ts` | Debugging tool that prints all bus traffic. |
| `docker-compose.yml` | NATS (port 4222, monitoring on 8222) and Postgres with TimescaleDB (port 5432). |

## Events

Every message uses one envelope: `id`, `type`, `source`, `time`, `data`. It is published on the subject `power.<type>`. To add an event, define it with `defineEvent` in `packages/events` and publish it with `ctx.publish`; the data is validated against the schema on the way out.
