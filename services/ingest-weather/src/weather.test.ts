import { weatherObserved, weatherWarningSchema } from "@britain-power/events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toWarnings } from "./met-office.ts";
import { toObservation, type OpenMeteoAnswer } from "./open-meteo.ts";

const places = [
  { id: "london", name: "London", lon: -0.13, lat: 51.51 },
  { id: "edinburgh", name: "Edinburgh", lon: -3.19, lat: 55.95 },
  { id: "belfast", name: "Belfast", lon: -5.93, lat: 54.6 },
];

describe("toObservation", () => {
  // A real answer for these three places.
  const answer = JSON.parse(readFileSync(new URL("./fixtures/current.json", import.meta.url), "utf8")) as OpenMeteoAnswer;

  it("pairs each answer with the place it was asked about", () => {
    const observation = toObservation(places, answer);
    expect(weatherObserved.schema.shape.data.safeParse(observation).success).toBe(true);
    expect(observation.measuredAt).toBe("2026-12-22T20:30:00.000Z");
    expect(observation.places.map((place) => place.id)).toEqual(["london", "edinburgh", "belfast"]);
    expect(observation.places[0]).toMatchObject({ name: "London", temperatureC: 6.8, windMph: 4.3, gustMph: 9.4, rainMm: 0, code: 3 });
  });

  it("refuses an answer that doesn't match the question", () => {
    expect(() => toObservation(places.slice(0, 2), answer)).toThrow(/2 places and got 3/);
  });
});

describe("toWarnings", () => {
  const feed = (items: string) =>
    `<?xml version="1.0"?><rss version="2.0"><channel><title>Met Office warnings for UK</title>${items}</channel></rss>`;

  it("reads an empty feed as no warnings", () => {
    expect(toWarnings(feed(""))).toEqual({ warnings: [], skipped: 0 });
  });

  it("reads the level from the title and tidies the text", () => {
    const { warnings, skipped } = toWarnings(
      feed(`<item>
        <title>Amber warning of wind affecting Wales &amp; South West England</title>
        <link>https://www.metoffice.gov.uk/weather/warnings-and-advice/uk-warnings#?id=abc</link>
        <description><![CDATA[Amber warning of wind affecting Wales & South West England:
          valid from 0900 Wed 23 Dec to 1800 Wed 23 Dec]]></description>
        <guid isPermaLink="false">abc</guid>
      </item>
      <item><title>Something else entirely</title></item>`),
    );
    expect(skipped).toBe(1);
    expect(warnings).toEqual([
      {
        id: "abc",
        level: "amber",
        title: "Amber warning of wind affecting Wales & South West England",
        detail: "Amber warning of wind affecting Wales & South West England: valid from 0900 Wed 23 Dec to 1800 Wed 23 Dec",
        link: "https://www.metoffice.gov.uk/weather/warnings-and-advice/uk-warnings#?id=abc",
      },
    ]);
    expect(weatherWarningSchema.safeParse(warnings[0]).success).toBe(true);
  });

  it("refuses a page that is not the feed", () => {
    expect(() => toWarnings("<html><body>Service unavailable</body></html>")).toThrow();
  });
});
