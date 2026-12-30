import { STAND_IN_API } from "../playwright.config.ts";

/** Fails the run if any page asked the stand-in API for something that was never recorded. */
export default async function teardown() {
  const missing = (await (await fetch(`${STAND_IN_API}/missing`)).json()) as string[];
  if (missing.length > 0) {
    throw new Error(`Pages asked for answers that were never recorded. Run e2e/record.ts again.\n${missing.join("\n")}`);
  }
}
