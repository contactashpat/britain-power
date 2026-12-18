import {
  generationHistorySchema,
  latestGenerationSchema,
  latestMarketSchema,
  marketHistorySchema,
  type GenerationHistory,
  type LatestGeneration,
  type LatestMarket,
  type MarketHistory,
} from "@britain-power/api-contract";
import { createServerFn } from "@tanstack/react-start";

const REQUEST_TIMEOUT_MS = 5_000;

/**
 * These run on the web server, never in the browser: the page talks to its
 * own server, and only that server knows where the API service lives.
 */
async function getFromApi(path: string): Promise<Response> {
  const apiUrl = process.env.API_URL ?? "http://localhost:4000";
  return fetch(`${apiUrl}${path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

/** Null while no reading has been recorded yet. */
export const getLatestGeneration = createServerFn({ method: "GET" }).handler(
  async (): Promise<LatestGeneration | null> => {
    const response = await getFromApi("/v1/generation/latest");
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`API responded ${response.status}`);
    return latestGenerationSchema.parse(await response.json());
  },
);

export const getLatestMarket = createServerFn({ method: "GET" }).handler(
  async (): Promise<LatestMarket> => {
    const response = await getFromApi("/v1/market/latest");
    if (!response.ok) throw new Error(`API responded ${response.status}`);
    return latestMarketSchema.parse(await response.json());
  },
);

export const getGenerationHistory = createServerFn({ method: "GET" }).handler(
  async (): Promise<GenerationHistory> => {
    const response = await getFromApi("/v1/generation/history?hours=24");
    if (!response.ok) throw new Error(`API responded ${response.status}`);
    return generationHistorySchema.parse(await response.json());
  },
);

export const getMarketHistory = createServerFn({ method: "GET" }).handler(
  async (): Promise<MarketHistory> => {
    const response = await getFromApi("/v1/market/history?hours=24");
    if (!response.ok) throw new Error(`API responded ${response.status}`);
    return marketHistorySchema.parse(await response.json());
  },
);
