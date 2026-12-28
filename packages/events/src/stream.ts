/**
 * The one JetStream stream that stores durable events. It lists domain
 * subjects explicitly so operational chatter (heartbeats) is not persisted.
 */
export const EVENT_STREAM = {
  name: "POWER_EVENTS",
  subjects: ["power.generation.>", "power.market.>", "power.grid.>", "power.outages.>", "power.gas.>", "power.water.>", "power.weather.>", "power.europe.>", "power.parliament.>", "power.economy.>", "power.health.>", "power.finances.>", "power.highlights.>"],
  /** The database is the long-term record; the stream only needs to cover outages. */
  maxAgeMs: 7 * 24 * 60 * 60 * 1000,
  /** How long the server remembers a de-duplication key. */
  duplicateWindowMs: 10 * 60 * 1000,
} as const;
