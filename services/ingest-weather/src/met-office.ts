import { WEATHER_WARNING_LEVELS, type WeatherWarning } from "@britain-power/events";

/**
 * The Met Office's public feed of severe weather warnings for the UK (RSS,
 * Crown copyright). The feed is a short, flat list, so it is read with a few
 * patterns rather than a full XML parser.
 */
const FEED = process.env.MET_OFFICE_WARNINGS_URL ?? "https://www.metoffice.gov.uk/public/data/PWSCache/WarningsRSS/Region/UK";
const REQUEST_TIMEOUT_MS = 30_000;

export async function fetchWarningsFeed(signal?: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(FEED, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`The Met Office responded ${response.status}`);
  return response.text();
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (text: string) =>
  text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => ENTITIES[name]!)
    .replace(/\s+/g, " ")
    .trim();
const field = (item: string, tag: string) => {
  const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(item);
  return match ? plain(match[1]!) || null : null;
};
const url = (text: string | null) => (text && URL.canParse(text) ? text : null);

/**
 * The warnings in the feed. Throws when the text is not the feed at all, so
 * that an error page is never mistaken for "no warnings". An item whose
 * title does not start with a warning colour is counted in `skipped`.
 */
export function toWarnings(xml: string): { warnings: WeatherWarning[]; skipped: number } {
  if (!/<rss[\s>]/.test(xml) || !/<channel[\s>]/.test(xml)) throw new Error("the Met Office feed is not in the expected form");
  const warnings: WeatherWarning[] = [];
  let skipped = 0;
  for (const [, item] of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)) {
    const title = field(item!, "title");
    const level = WEATHER_WARNING_LEVELS.find((each) => title?.toLowerCase().startsWith(each));
    if (!title || !level) {
      skipped++;
      continue;
    }
    const link = url(field(item!, "link"));
    const detail = field(item!, "description");
    warnings.push({ id: field(item!, "guid") ?? link ?? title, level, title, detail: detail === title ? null : detail, link });
  }
  return { warnings, skipped };
}
