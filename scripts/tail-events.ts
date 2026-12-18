// Print every event on the bus. Usage: pnpm events:tail
import { ALL_SUBJECTS } from "@britain-power/events";
import { connect } from "@nats-io/transport-node";

const nats = await connect({
  servers: process.env.NATS_URL ?? "nats://localhost:4222",
  name: "tail-events",
});
process.once("SIGINT", () => void nats.close());

console.error(`listening on ${ALL_SUBJECTS}`);
for await (const message of nats.subscribe(ALL_SUBJECTS)) {
  console.log(message.subject, message.string());
}
