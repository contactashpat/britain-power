/**
 * The file a recorded API answer is kept in, worked out from the address asked for.
 * The recorder and the stand-in API both use this, so they always agree.
 *
 * `from` is left out of the name: one full-length recording serves every stretch,
 * and the stand-in trims it. Economy answers are Britain's unless a country is named.
 */
export function fixtureName(address: string): string {
  const url = new URL(address, "http://api");
  const params = new URLSearchParams(url.search);
  params.delete("from");
  if (url.pathname.startsWith("/v1/economy/") && !params.has("country")) params.set("country", "GB");
  const parts = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}-${value}`);
  const name = [url.pathname.replace(/^\/v1\//, "").replaceAll("/", "."), ...parts].join(".");
  // Names come from addresses, so anything that could leave the folder is refused.
  if (!/^[A-Za-z0-9.-]+$/.test(name) || name.includes("..")) throw new Error(`No recording can be named for ${address}`);
  return `${name}.json`;
}

export const FIXTURES = new URL("./fixtures/", import.meta.url);
/** Holds the moment the recordings were made. */
export const RECORDED_AT = "recorded-at.json";
