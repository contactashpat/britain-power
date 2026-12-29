import { createFileRoute, redirect } from "@tanstack/react-router";

/** This country once had a page of its own. Old links land on the shared page, with only it switched on. */
export const Route = createFileRoute("/economy_/us")({
  beforeLoad: () => {
    throw redirect({ to: "/economy/countries", search: { with: "US" } });
  },
});
