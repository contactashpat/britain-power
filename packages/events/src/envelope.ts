import { z } from "zod";

/**
 * Every message on the bus is wrapped in the same envelope, so a consumer can
 * route, de-duplicate (by `id`) and order (by `time`) without knowing the payload.
 */
export interface EventDefinition<Type extends string, Data extends z.ZodType> {
  /** Stable name, e.g. "generation.updated". Never reuse a name for a different shape. */
  type: Type;
  /** NATS subject the event is published on. */
  subject: string;
  /**
   * Durable events are stored in the JetStream stream, so a consumer that was
   * down receives them when it returns. The rest are fire-and-forget.
   */
  durable: boolean;
  schema: z.ZodObject<{
    id: z.ZodUUID;
    type: z.ZodLiteral<Type>;
    source: z.ZodString;
    time: z.ZodISODateTime;
    data: Data;
  }>;
}

export type EventOf<D> =
  D extends EventDefinition<string, z.ZodType> ? z.infer<D["schema"]> : never;
export type DataOf<D> = EventOf<D> extends { data: infer T } ? T : never;

export const SUBJECT_PREFIX = "power";
/** Matches every event in the system. */
export const ALL_SUBJECTS = `${SUBJECT_PREFIX}.>`;

export function defineEvent<Type extends string, Data extends z.ZodType>(
  type: Type,
  data: Data,
  options: { durable?: boolean } = {},
): EventDefinition<Type, Data> {
  return {
    type,
    subject: `${SUBJECT_PREFIX}.${type}`,
    durable: options.durable ?? false,
    schema: z.object({
      id: z.uuid(),
      type: z.literal(type),
      source: z.string().min(1),
      time: z.iso.datetime(),
      data,
    }),
  };
}

/** Build and validate an event. Throws if `data` does not match the contract. */
export function createEvent<Type extends string, Data extends z.ZodType>(
  def: EventDefinition<Type, Data>,
  source: string,
  data: z.input<Data>,
): z.infer<EventDefinition<Type, Data>["schema"]> {
  return def.schema.parse({
    id: crypto.randomUUID(),
    type: def.type,
    source,
    time: new Date().toISOString(),
    data,
  });
}

/** Parse a raw message body. Throws if it is not a valid event of this type. */
export function parseEvent<Type extends string, Data extends z.ZodType>(
  def: EventDefinition<Type, Data>,
  raw: string,
): z.infer<EventDefinition<Type, Data>["schema"]> {
  return def.schema.parse(JSON.parse(raw));
}
