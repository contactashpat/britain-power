import { createFileRoute } from "@tanstack/react-router";
import { HEALTH_KIT } from "../health";
import { ComparePage, compareSearch, DEFAULT_COMPARE_RANGE } from "../history/ComparePage";
import { chosenFrom } from "../measures";
import { Page } from "../page";
import { getHealthCompare } from "../server/api";

export const Route = createFileRoute("/health_/compare")({
  validateSearch: (search) => compareSearch(HEALTH_KIT, search),
  loaderDeps: ({ search }) => ({ show: search.show ?? "", range: search.range ?? DEFAULT_COMPARE_RANGE }),
  loader: ({ deps }) => getHealthCompare({ data: { measures: chosenFrom(HEALTH_KIT.order, HEALTH_KIT.compareDefault, deps.show), range: deps.range } }),
  head: () => ({ meta: [{ title: HEALTH_KIT.compareTitle }] }),
  component: () => <ComparePage kit={HEALTH_KIT} page={Route.useLoaderData()} search={Route.useSearch()} />,
  errorComponent: () => (
    <Page title={HEALTH_KIT.compareTitle}>
      <p className="notice">The data service isn't responding. Try again in a moment.</p>
    </Page>
  ),
});
