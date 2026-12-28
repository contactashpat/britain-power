import { createFileRoute } from "@tanstack/react-router";
import { ECONOMY_KIT } from "../economy";
import { BackLinks, HistoryPage } from "../history/HistoryPage";
import { Page } from "../page";
import { getEconomyMeasure, isHistoryRange, type HistoryRange } from "../server/api";

export const Route = createFileRoute("/economy_/$indicator")({
  validateSearch: (search): { range?: HistoryRange } => (isHistoryRange(search.range) && search.range !== "all" ? { range: search.range } : {}),
  loaderDeps: ({ search }) => ({ range: search.range ?? "all" }),
  loader: ({ params, deps }) => getEconomyMeasure({ data: { indicator: params.indicator, range: deps.range } }),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${ECONOMY_KIT.wording[loaderData.indicator.id].label} over time` : "Economy" }] }),
  component: () => <HistoryPage kit={ECONOMY_KIT} page={Route.useLoaderData()} />,
  errorComponent: () => (
    <Page title="Economy">
      <p className="notice">The data service isn't responding. Try again in a moment.</p>
      <BackLinks kit={ECONOMY_KIT} />
    </Page>
  ),
});
