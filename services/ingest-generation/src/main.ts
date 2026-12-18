import { runService } from "@britain-power/service-kit";

// Milestone 1: the service only proves it is alive.
// Milestone 2 adds polling Elexon and publishing `generation.updated`.
await runService("ingest-generation");
