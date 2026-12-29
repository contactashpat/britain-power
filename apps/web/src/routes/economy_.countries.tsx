import { createFileRoute } from "@tanstack/react-router";
import { CountriesCompare, CountriesError, COUNTRIES_DEFAULT_RANGE, COUNTRIES_TITLE, countriesSearch } from "../CountriesCompare";
import { countriesFrom, SHARED_MEASURES } from "../economy-countries";
import { getEconomyCountries } from "../server/api";

export const Route = createFileRoute("/economy_/countries")({
  validateSearch: countriesSearch,
  loaderDeps: ({ search }) => ({ others: countriesFrom(search.with), range: search.range ?? COUNTRIES_DEFAULT_RANGE }),
  loader: ({ deps }) => getEconomyCountries({ data: { range: deps.range, others: deps.others, measures: SHARED_MEASURES.map((measure) => measure.id) } }),
  head: () => ({ meta: [{ title: COUNTRIES_TITLE }] }),
  component: () => <CountriesCompare page={Route.useLoaderData()} />,
  errorComponent: CountriesError,
});
