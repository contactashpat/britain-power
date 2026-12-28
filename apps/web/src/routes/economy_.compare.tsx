import { createFileRoute } from "@tanstack/react-router";
import { ECONOMY_KIT } from "../economy";
import { ComparePage, compareSearch, DEFAULT_COMPARE_RANGE } from "../history/ComparePage";
import { chosenFrom } from "../measures";
import { Page } from "../page";
import { getEconomyCompare } from "../server/api";

export const Route = createFileRoute("/economy_/compare")({
  validateSearch: (search) => compareSearch(ECONOMY_KIT, search),
  loaderDeps: ({ search }) => ({ show: search.show ?? "", range: search.range ?? DEFAULT_COMPARE_RANGE }),
  loader: ({ deps }) => getEconomyCompare({ data: { measures: chosenFrom(ECONOMY_KIT.order, ECONOMY_KIT.compareDefault, deps.show), range: deps.range } }),
  head: () => ({ meta: [{ title: ECONOMY_KIT.compareTitle }] }),
  component: () => <ComparePage kit={ECONOMY_KIT} page={Route.useLoaderData()} search={Route.useSearch()} />,
  errorComponent: () => (
    <Page title={ECONOMY_KIT.compareTitle}>
      <p className="notice">The data service isn't responding. Try again in a moment.</p>
    </Page>
  ),
});
