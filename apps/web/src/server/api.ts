import { latestGenerationSchema, type LatestGeneration } from "@britain-power/api-contract";
import { createServerFn } from "@tanstack/react-start";

const REQUEST_TIMEOUT_MS = 5_000;

/**
 * Runs on the web server, never in the browser: the page talks to its own
 * server, and only that server knows where the API service lives.
 * Returns null while no reading has been recorded yet.
 */
export const getLatestGeneration = createServerFn({ method: "GET" }).handler(
  async (): Promise<LatestGeneration | null> => {
    const apiUrl = process.env.API_URL ?? "http://localhost:4000";
    const response = await fetch(`${apiUrl}/v1/generation/latest`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`API responded ${response.status}`);
    return latestGenerationSchema.parse(await response.json());
  },
);
