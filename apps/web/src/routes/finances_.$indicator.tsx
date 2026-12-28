import { createFileRoute } from "@tanstack/react-router";
import { FINANCES_KIT } from "../finances";
import { BackLinks, HistoryPage } from "../history/HistoryPage";
import { Page } from "../page";
import { getFinancesMeasure, isHistoryRange, type HistoryRange } from "../server/api";

export const Route = createFileRoute("/finances_/$indicator")({
  validateSearch: (search): { range?: HistoryRange } => (isHistoryRange(search.range) && search.range !== "all" ? { range: search.range } : {}),
  loaderDeps: ({ search }) => ({ range: search.range ?? "all" }),
  loader: ({ params, deps }) => getFinancesMeasure({ data: { indicator: params.indicator, range: deps.range } }),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${FINANCES_KIT.wording[loaderData.indicator.id].label} over time` : "Public money" }] }),
  component: () => <HistoryPage kit={FINANCES_KIT} page={Route.useLoaderData()} />,
  errorComponent: () => (
    <Page title="Public money">
      <p className="notice">The data service isn't responding. Try again in a moment.</p>
      <BackLinks kit={FINANCES_KIT} />
    </Page>
  ),
});
