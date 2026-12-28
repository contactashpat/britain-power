import { createFileRoute } from "@tanstack/react-router";
import { FINANCES_KIT } from "../finances";
import { ComparePage, compareSearch, DEFAULT_COMPARE_RANGE } from "../history/ComparePage";
import { chosenFrom } from "../measures";
import { Page } from "../page";
import { getFinancesCompare } from "../server/api";

export const Route = createFileRoute("/finances_/compare")({
  validateSearch: (search) => compareSearch(FINANCES_KIT, search),
  loaderDeps: ({ search }) => ({ show: search.show ?? "", range: search.range ?? DEFAULT_COMPARE_RANGE }),
  loader: ({ deps }) => getFinancesCompare({ data: { measures: chosenFrom(FINANCES_KIT.order, FINANCES_KIT.compareDefault, deps.show), range: deps.range } }),
  head: () => ({ meta: [{ title: FINANCES_KIT.compareTitle }] }),
  component: () => <ComparePage kit={FINANCES_KIT} page={Route.useLoaderData()} search={Route.useSearch()} />,
  errorComponent: () => (
    <Page title={FINANCES_KIT.compareTitle}>
      <p className="notice">The data service isn't responding. Try again in a moment.</p>
    </Page>
  ),
});
