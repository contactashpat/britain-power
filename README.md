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

### Browser tests

`pnpm test:browser` builds the site and opens every page in a real browser, at desktop and phone widths. It checks that each page loads without errors and fits the screen, then clicks through the controls: country chips, range tabs, measure toggles, chart hover, the top bar and the front page's links.

The tests need nothing running. The site is pointed at a stand-in API (`apps/web/e2e/stand-in-api.ts`) that replays answers recorded from the real one, kept in `apps/web/e2e/fixtures`. Every answer is still checked against the shared contract, so if the API's shape changes the tests fail until the recordings are made again:

```sh
API_URL=http://localhost:4000 pnpm --filter @britain-power/web test:browser:record
```

The first run on a machine needs the browser: `pnpm --filter @britain-power/web exec playwright install chromium`.

## How data flows

```
Elexon, Sheffield Solar ──poll──▶ ingest-generation ──generation.*──▶ NATS JetStream
Elexon, NESO, Octopus ───poll──▶ ingest-market ──────market.*──────▶      │
                                                                          │
                                                         recorder ◀───────┘
                                                            │ writes
                                                         Postgres
                                                            │ reads
                                    page ◀── web server ◀── api
```

| Path | What it does |
|---|---|
| `services/ingest-generation` | Polls Elexon's fuel-mix feed, translates its codes into our own, publishes `generation.updated`. Resumes from the last reading on the bus. Also polls Sheffield Solar's estimate of solar output (`generation.solar.updated`), each large station's planned output, changed by the control room's instructions to run above or below it (`generation.stations.updated`) and the grid's frequency (`grid.frequency.updated`). |
| `services/ingest-market` | Polls Elexon's wholesale price, NESO's carbon intensity and Octopus's Agile household tariff, publishes `market.price.updated`, `market.carbon.updated` and `market.household.updated`. The tariff's region is set by `OCTOPUS_REGION` (default `C`, London). |
| `services/ingest-outages` | Polls UK Power Networks' open list of live power cuts and publishes the whole list as `outages.updated`. Covers London, the South East and the East of England only. |
| `services/ingest-gas` | Polls National Gas Transmission's data portal: live flows (what each entry point is putting in, what each kind of user is taking, gas in the pipes) every 10 minutes as `gas.flows.updated`, and the once-a-day figures (price, storage, opening linepack) hourly as `gas.daily.updated`. |
| `services/ingest-water` | Polls the Environment Agency's flood-monitoring API (England only) every 15 minutes: flood warnings in force as `water.floods.updated`, the newest level at each river station as `water.levels.updated`, and a summary of all rain gauges as `water.rainfall.updated`. Once a day it publishes the stations and their usual ranges as `water.stations.updated`. |
| `services/ingest-weather` | Every 15 minutes: the current weather at 16 places across the UK from Open-Meteo as `weather.observed`, and the Met Office's severe weather warnings as `weather.warnings.updated`. |
| `services/ingest-europe` | Every 30 minutes, one country at a time (the source refuses quick callers): each of 12 European countries' generation by kind of source from Energy-Charts as `europe.generation.updated`, its day-ahead price as `europe.price.updated`, and the electricity crossing each of its borders as `europe.flows.updated`. |
| `services/recorder` | Consumes events and writes them to Postgres. Owns the schema (`migrations/`). |
| `services/api` | Read-only HTTP API on port 4000: `/v1/generation/latest`, `/v1/generation/history`, `/v1/generation/stations`, `/v1/grid/frequency` (`?minutes=`, default 60), `/v1/outages`, `/v1/market/latest`, `/v1/market/history` (history takes `?hours=`, default 24), and `/v1/status`. |
| `services/ingest-parliament` | The House of Commons from Parliament's own open data: seats by party (`parliament.seats.updated`, every six hours), recent votes (`parliament.divisions.updated`, every 10 minutes), bills (`parliament.bills.updated`), the most-signed open petitions (`parliament.petitions.updated`) and the Commons' coming business (`parliament.business.updated`). |
| `services/ingest-economy` | The headline measures of the economy as `economy.indicator.updated`, one event per measure carrying its recent history: Bank Rate, the pound against the dollar and euro, and the 10-year gilt yield from the Bank of England (every three hours); inflation, unemployment, employment, wage growth and GDP growth from the Office for National Statistics (every six hours). Each series is kept as far back as its publisher goes (1975 for Bank Rate, 1955 for GDP); the Bank's fifty years of daily figures are re-read once a day and sent as several events, because one would be too large. The API serves any stretch of one measure from `/v1/economy/history`. Each event names its country (`GB` here); the tables and `/v1/economy/latest` and `/v1/economy/history` take a `country`, Britain by default. |
| `services/ingest-economy-us` | The United States' headline economic figures, as the same `economy.indicator.updated` event with `country: "US"`: unemployment, inflation and pay growth from the Bureau of Labor Statistics (without a key it allows 25 requests a day, so this reads twice a day), the Federal Reserve's rate from the New York Fed, ten-year borrowing costs from the US Treasury, and quarterly growth from the OECD. |
| `services/ingest-economy-eu` | The headline economic figures of eight European countries (Germany, France, Italy, Spain, the Netherlands, Sweden, Denmark, Norway), as the same `economy.indicator.updated` event with each one's `country` code. Unemployment, inflation, growth and pay come from Eurostat, measured the same way in every country it covers, so another country is one more code in a list. The interest rate is the European Central Bank's deposit rate for the euro countries, the Riksbank's for Sweden, Norges Bank's for Norway and Danmarks Nationalbank's certificates of deposit rate for Denmark. The 10-year government bond yield is daily from the Deutsche Bundesbank and Norges Bank, and Eurostat's monthly average for the rest. None needs a key |
| `services/highlights` | The one service that both listens and publishes. Consumes the economy, health and public finances events, keeps each measure's whole history in its own `highlights` schema (it does not read the recorder's tables), and publishes `highlights.noticed` when a newest figure is the highest or lowest for at least five years, or a central bank rate has just changed. Each highlight has an id that names the fact, so noticing it twice stores it once. Served at `/v1/highlights` and shown at the top of the front page |
| `services/ingest-finances` | The UK's public finances, as `finances.indicator.updated`, one event per measure carrying its whole history: borrowing, debt, receipts, spending, debt interest, benefits and the four largest taxes. From the Office for National Statistics' monthly public sector finances, read every six hours. Money that flows is published as the total over the twelve months to each month, in £ billion, because single months swing with the tax calendar. |
| `services/ingest-health` | How England's health service and its winter illnesses are doing, as `health.indicator.updated`, one event per measure carrying its recent history. From NHS England (twice a day; it has no API, so the reader opens each statistics page, finds that month's file and reads it): A&E four-hour and 12-hour waits from one CSV a month, ambulance response times from a CSV, and the waiting list from an `.xlsx` workbook read by a small parser in `src/xlsx.ts`. From the UK Health Security Agency's dashboard API (every six hours): weekly hospital admissions for flu and RSV, and the share of Covid tests that are positive. Each series is kept as far back as its source goes (2007 for the waiting list, 2015 for flu, 2018 for A&E), with the long history re-read daily or weekly. The A&E four-hour share is added up hospital by hospital, leaving out the trusts that sent no four-hour figures from 2019 to 2023, which reproduces NHS England's published percentage. The API serves any stretch of one measure from `/v1/health/history`. |
| `apps/web` | TanStack Start site on port 3000: a front page with a short list of what is worth noticing and one card per system, and a page per system (`/power`, `/gas`, `/water`, `/europe`, `/economy`, `/finances`, `/health`, `/parliament`), plus `/economy/<measure>` for one measure's full history and `/economy/compare` for several measures on charts that line up; `/economy/countries` sets Britain beside up to five of nine other countries, measure by measure, with each country switched on or off (`?with=US,DE`), and lists what is worth noticing among them; health and the public finances have the same two under `/health` and `/finances`. Both families are described to the shared pages by a "kit" (`src/measures.ts`), so the history and compare pages are written once in `src/history` laid out as a one-screen dashboard on wide screens and a single column on narrow ones. `src/systems.ts` lists the systems; `src/page.tsx` holds what every page shares. Its server calls the API; the browser never does. The map outline and power station positions are generated ahead of time by `pnpm --filter @britain-power/web build:map`; the station list comes from `packages/stations`. |
| `packages/events` | The bus contract: every event's name, subject and schema. |
| `packages/gas-network` | Reference data: where gas enters the national pipe network, with positions and where each entry point's gas is from. Curated by hand in `src/entry-points.json`. |
| `packages/europe-grid` | Reference data: the European countries the site follows, with the market zone whose price stands for each. |
| `packages/ons` | The one client for the Office for National Statistics' time series, shared by the economy and public finances readers: fetching a series by its code, and reading its months, quarters and release dates. |
| `packages/stations` | Reference data: Britain's large power stations, with their positions, capacities and Elexon unit codes. Curated by hand in `src/stations.json`. Every other working wind farm is in `src/wind-farms.json`, and `src/wind-farm-units.json` gives the unit codes of the hundred or so of them that report their output to the grid, matched by hand against Elexon's register of generating units. The farm list is built from the government's Renewable Energy Planning Database (Open Government Licence v3.0) by `scripts/build-wind-farms.ts`; rerun it with a newer download to refresh the list. |
| `packages/api-contract` | The HTTP contract between `api` and `web`. |
| `packages/service-kit` | What every service does the same way: connect, heartbeat, publish, consume, shut down cleanly. |
| `docker-compose.yml` | NATS (4222, monitoring on 8222), Postgres with TimescaleDB (5432) and Jaeger (UI on 16686). |

## Events

Every message uses one envelope: `id`, `type`, `source`, `time`, `data`, published on the subject `power.<type>`. Define an event with `defineEvent` in `packages/events` and publish it with `ctx.publish`; the data is validated on the way out.

Events marked `durable` are stored in the `POWER_EVENTS` stream for seven days, so a service that was down receives what it missed. Delivery is at least once, so consumers must tolerate seeing an event twice: the recorder does this with a primary key and an upsert.

## When things fail

| What stops | What happens |
|---|---|
| A data feed | The ingestor retries after 10 seconds, doubling up to 10 minutes, and reports the problem in its heartbeat. Once readings are over 20 minutes old the page says so. |
| An ingestor | Readings stop; the page labels its figures with their age. On restart the ingestor resumes from the last reading on the bus. |
| The recorder | Events wait in the stream (for up to seven days) and are written when it returns. |
| The API | The web server keeps showing the last figures it fetched, marked as not live. |
| NATS or Postgres | Services keep retrying their connection; the page falls back as above. |

Every service sends a heartbeat every ten seconds. The API listens and serves `/v1/status`, which the page shows under "Behind the scenes".

## Tracing

Each poll, publish, event handler and API request is a span, and the trace id travels in the message headers, so one reading can be followed from the feed to the database. Open http://localhost:16686, pick a service and search. Log lines written during a span carry the same `traceId`. Set `OTEL_SDK_DISABLED=true` to turn tracing off, or `OTEL_EXPORTER_OTLP_ENDPOINT` to send it elsewhere.

## Deploy to a server

`docker-compose.prod.yml` runs everything in containers: the four services, the page, NATS, Postgres, and Caddy in front for HTTPS. Only Caddy is reachable from outside. A server with 2 GB of memory is enough.

On a server with Docker installed:

```sh
git clone https://github.com/contactashpat/britain-power.git && cd britain-power
cp deploy/env.example .env      # set POSTGRES_PASSWORD, and SITE_ADDRESS to your domain
docker compose -f docker-compose.prod.yml up -d --build
```

With `SITE_ADDRESS` set to a domain whose DNS points at the server, Caddy obtains and renews the certificate itself. To update, `git pull` and run the last command again. To run the same stack on your own machine without clashing with development, add `HTTP_PORT=8080` and `HTTPS_PORT=8443` to `.env`, then:

```sh
pnpm prod:up      # build and start; the page is at http://localhost:8080
pnpm prod:logs    # follow the logs
pnpm prod:down    # stop; recorded data is kept
```

To show it to someone else, `pnpm prod:share` opens a temporary public address (a Cloudflare quick tunnel, which needs `cloudflared` installed but no account) and prints it. The address lasts until you press Ctrl+C and is different each time.

While it is stopped nothing is recorded. On the next start the readers fetch about the last 24 hours again.

Every push runs typecheck, tests, the browser tests and the image builds in GitHub Actions (`.github/workflows/ci.yml`).
