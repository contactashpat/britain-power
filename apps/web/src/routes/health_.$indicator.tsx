import { createFileRoute } from "@tanstack/react-router";
import { HEALTH_KIT } from "../health";
import { BackLinks, HistoryPage } from "../history/HistoryPage";
import { Page } from "../page";
import { getHealthMeasure, isHistoryRange, type HistoryRange } from "../server/api";

export const Route = createFileRoute("/health_/$indicator")({
  validateSearch: (search): { range?: HistoryRange } => (isHistoryRange(search.range) && search.range !== "all" ? { range: search.range } : {}),
  loaderDeps: ({ search }) => ({ range: search.range ?? "all" }),
  loader: ({ params, deps }) => getHealthMeasure({ data: { indicator: params.indicator, range: deps.range } }),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${HEALTH_KIT.wording[loaderData.indicator.id].label} over time` : "Health" }] }),
  component: () => <HistoryPage kit={HEALTH_KIT} page={Route.useLoaderData()} />,
  errorComponent: () => (
    <Page title="Health">
      <p className="notice">The data service isn't responding. Try again in a moment.</p>
      <BackLinks kit={HEALTH_KIT} />
    </Page>
  ),
});
