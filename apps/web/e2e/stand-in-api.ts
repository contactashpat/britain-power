// A stand-in for the API service: it replays recorded answers, so the browser
// tests need no database, no event stream and no outside feeds.
//
// Two things are done to a recording before it is sent:
//  - every moment in it is moved forward by the whole days since it was made,
//    so "live" readings are always recent and the pages don't call them stale;
//  - a history is trimmed to the `from` date asked for, as the real API would.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { FIXTURES, fixtureName, RECORDED_AT } from "./fixture-name.ts";

const DAY_MS = 86_400_000;
const MOMENT = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;

/** Every moment in the text, moved forward by whole days. Calendar days such as "2026-10-01" are left alone. */
export function shifted(text: string, days: number): string {
  if (days === 0) return text;
  return text.replace(MOMENT, (moment) => new Date(Date.parse(moment) + days * DAY_MS).toISOString());
}

/** A recorded history, keeping only the figures on or after the day asked for. */
export function trimmed(text: string, from: string | null): string {
  if (!from) return text;
  const answer = JSON.parse(text) as { points?: { period: string }[] };
  if (!Array.isArray(answer.points)) return text;
  return JSON.stringify({ ...answer, points: answer.points.filter((point) => point.period >= from) });
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4100);
  const { recordedAt } = JSON.parse(await readFile(new URL(RECORDED_AT, FIXTURES), "utf8")) as { recordedAt: string };
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(recordedAt)) / DAY_MS));

  /** Addresses a page asked for that were never recorded. The test run fails if there are any. */
  const missing = new Set<string>();

  const server = createServer(async (request, response) => {
    const send = (status: number, body: string) => response.writeHead(status, { "content-type": "application/json" }).end(body);
    const address = request.url ?? "/";
    if (address === "/healthz") return send(200, '{"ok":true}');
    if (address === "/missing") return send(200, JSON.stringify([...missing]));
    try {
      const recording = await readFile(new URL(fixtureName(address), FIXTURES), "utf8");
      const from = new URL(address, "http://api").searchParams.get("from");
      send(200, shifted(trimmed(recording, from), days));
    } catch {
      // A page asking for something unrecorded means the recordings need making again.
      missing.add(address);
      send(404, JSON.stringify({ error: `No recording for ${address}` }));
    }
  });
  server.listen(port, () => console.log(`stand-in API listening on ${port}, recordings moved forward ${days} days`));
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => server.close(() => process.exit(0)));
}
