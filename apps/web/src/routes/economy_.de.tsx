import { createFileRoute } from "@tanstack/react-router";
import { CountriesCompare, CountriesError, COUNTRIES_DEFAULT_RANGE, countriesSearch } from "../CountriesCompare";
import { COMPARISONS, SHARED_MEASURES } from "../economy-countries";
import { getEconomyCountries } from "../server/api";

export const Route = createFileRoute("/economy_/de")({
  validateSearch: countriesSearch,
  loaderDeps: ({ search }) => ({ range: search.range ?? COUNTRIES_DEFAULT_RANGE }),
  loader: ({ deps }) => getEconomyCountries({ data: { range: deps.range, other: "DE", measures: SHARED_MEASURES.map((measure) => measure.id) } }),
  head: () => ({ meta: [{ title: COMPARISONS.DE.title }] }),
  component: () => <CountriesCompare page={Route.useLoaderData()} />,
  errorComponent: () => <CountriesError other="DE" />,
});
