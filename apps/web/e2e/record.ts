// Saves real answers from a running API, for the browser tests to replay.
//   API_URL=http://localhost:4000 node e2e/record.ts
// Run it again whenever the API's answers change shape. To renew one family
// and keep the rest as they are, name it:
//   API_URL=http://localhost:4000 node e2e/record.ts economy
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { COUNTRIES } from "@britain-power/events";
import { FIXTURES, fixtureName, RECORDED_AT } from "./fixture-name.ts";

const api = process.env.API_URL ?? "http://localhost:4000";
/** The one family to record again, such as "economy". Everything when left out. */
const only = process.argv[2];
const wanted = (address: string) => !only || address.startsWith(`/v1/${only}/`);

/** Addresses the pages ask for that take no measure name. */
const FIXED = [
  "/v1/status",
  "/v1/generation/latest",
  "/v1/generation/history?hours=24",
  "/v1/generation/stations",
  "/v1/grid/frequency?minutes=60",
  "/v1/market/latest",
  "/v1/market/history?hours=24",
  "/v1/outages",
  "/v1/gas/latest",
  "/v1/gas/history?hours=24",
  "/v1/water/latest",
  "/v1/water/rain?hours=24",
  "/v1/weather/latest",
  "/v1/europe/latest",
  "/v1/parliament/latest",
  "/v1/highlights",
  "/v1/health/latest",
  "/v1/finances/latest",
  ...COUNTRIES.map((country) => `/v1/economy/latest?country=${country}`),
];

async function read(address: string): Promise<string> {
  const response = await fetch(`${api}${address}`, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`API responded ${response.status} for ${address}`);
  return response.text();
}

const recordedAt = new Date().toISOString();
const saved = new Map<string, string>();
const save = async (address: string) => {
  const body = await read(address);
  saved.set(fixtureName(address), body);
  return JSON.parse(body) as { indicators?: { id: string }[] };
};

for (const address of FIXED.filter(wanted)) await save(address);
// Every measure's whole history, so any stretch and any choice of measures can be replayed.
for (const family of (["health", "finances"] as const).filter((each) => wanted(`/v1/${each}/`))) {
  const latest = JSON.parse(saved.get(fixtureName(`/v1/${family}/latest`))!) as { indicators: { id: string }[] };
  for (const { id } of latest.indicators) await save(`/v1/${family}/history?indicator=${id}`);
}
for (const country of wanted("/v1/economy/") ? COUNTRIES : []) {
  const latest = JSON.parse(saved.get(fixtureName(`/v1/economy/latest?country=${country}`))!) as { indicators: { id: string }[] };
  for (const { id } of latest.indicators) await save(`/v1/economy/history?country=${country}&indicator=${id}`);
}

// Only replace the old recordings once every address has answered.
await mkdir(FIXTURES, { recursive: true });
if (!only) for (const old of await readdir(FIXTURES)) await rm(new URL(old, FIXTURES));
for (const [name, body] of saved) await writeFile(new URL(name, FIXTURES), body);
// The moment is what "live" readings are moved forward from, so it only changes when they are all recorded again.
if (!only) await writeFile(new URL(RECORDED_AT, FIXTURES), `${JSON.stringify({ recordedAt })}\n`);
const bytes = [...saved.values()].reduce((sum, body) => sum + body.length, 0);
console.log(`Recorded ${saved.size} answers from ${api} (${Math.round(bytes / 1024)} KB)`);
