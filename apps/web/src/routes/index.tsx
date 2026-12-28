import { createFileRoute, Link } from "@tanstack/react-router";
import { formatGw, formatPercent, formatTime } from "../format";
import { AutoRefresh, Page, SystemStatus } from "../page";
import { getOverview } from "../server/api";
import { formatMcm, GAS_SOURCE_PHRASES, gasByGroup } from "../gas";
import { britainMix, combined, countryMixes } from "../europe";
import { formatValue, indicatorsById, periodLabel } from "../economy";
import { formatValue as formatMoney, indicatorsById as financesById, periodLabel as moneyPeriod } from "../finances";
import { formatStandard, formatValue as formatHealth, indicatorsById as healthById, periodLabel as healthPeriod } from "../health";
import { highlightLines } from "../highlights";
import { balance } from "../parliament";
import { supplyMix } from "../sources";
import { countOf, floodCounts, formatCount } from "../water";
import { SITE_NAME, SYSTEMS, type SystemPath } from "../systems";

export const Route = createFileRoute("/")({
  loader: () => getOverview(),
  component: Home,
});

interface Summary {
  /** The one figure that sums the system up, and what it measures. */
  figure: string;
  unit: string;
  line: string;
  /** When the figure was measured. Null for one that holds for the whole day. */
  at: string | null;
}

/** The front page: one card per system, each with its headline figure and a way in. */
function Home() {
  const overview = Route.useLoaderData();
  const { generation } = overview;
  const gasFlows = overview.gas?.flows;
  const floods = overview.water?.floods;
  const mixes = overview.europe ? countryMixes(overview.europe, britainMix(generation, null)) : [];
  const allEurope = combined(mixes);
  const seats = overview.parliament?.seats;
  const commons = seats && balance(seats);
  const lastVote = overview.parliament?.divisions[0];
  const economy = overview.economy && indicatorsById(overview.economy);
  const health = overview.health && healthById(overview.health);
  const finances = overview.finances && financesById(overview.finances);
  const biggestGas = gasFlows && gasByGroup(gasFlows)[0];
  const biggest = generation && supplyMix(generation)[0];
  const noticed = highlightLines(overview.highlights, 6);

  const summaries: Record<SystemPath, Summary | null> = {
    "/power": generation && {
      figure: formatGw(generation.totals.supplyMw),
      unit: "GW",
      line: biggest
        ? `being supplied; ${biggest.label.toLowerCase()} is the biggest source at ${formatPercent(biggest.share)}%`
        : "being supplied",
      at: generation.measuredAt,
    },
    "/gas": gasFlows
      ? {
          figure: formatMcm(gasFlows.supplyMcmPerDay),
          unit: "million m³ a day",
          line: biggestGas
            ? `coming in; the biggest source is ${GAS_SOURCE_PHRASES[biggestGas.key]} at ${formatPercent(biggestGas.mcmPerDay / gasFlows.supplyMcmPerDay)}%`
            : "coming in",
          at: gasFlows.measuredAt,
        }
      : null,
    "/water": floods?.observedAt && floods.current
      ? {
          figure: formatCount(floods.warnings.length),
          unit: floods.warnings.length === 1 ? "flood warning or alert" : "flood warnings and alerts",
          line: `in force in England, ${countOf(floodCounts(floods.warnings).severe, "severe")}; ${formatCount(overview.water!.rivers.counts.high)} rivers above their usual range`,
          at: floods.observedAt,
        }
      : null,
    "/europe": allEurope
      ? {
          figure: formatPercent(allEurope.lowCarbon),
          unit: "% low-carbon",
          line: `of the electricity made in ${mixes.length} countries; ${mixes[0]!.name} is the cleanest at ${formatPercent(mixes[0]!.lowCarbon)}%`,
          at: mixes.reduce((a, b) => (a.measuredAt < b.measuredAt ? a : b)).measuredAt,
        }
      : null,
    "/economy": economy?.inflation
      ? {
          figure: formatValue("inflation", economy.inflation.latest.value).replace("%", ""),
          unit: "% inflation",
          line: [
            `prices in ${periodLabel("inflation", economy.inflation.latest.period)} against a year earlier`,
            ...(economy.bankRate ? [`Bank Rate is ${formatValue("bankRate", economy.bankRate.latest.value)}`] : []),
            ...(economy.unemployment ? [`unemployment ${formatValue("unemployment", economy.unemployment.latest.value)}`] : []),
          ].join("; "),
          at: null,
        }
      : null,
    "/finances": finances?.borrowing
      ? {
          figure: formatMoney("borrowing", finances.borrowing.latest.value).replace(/ (billion|trillion)$/, ""),
          unit: "billion borrowed",
          line: [
            `by the state in ${moneyPeriod("borrowing", finances.borrowing.latest.period)}`,
            ...(finances.debtShare ? [`its debt is ${formatMoney("debtShare", finances.debtShare.latest.value)} of a year's economic output`] : []),
            ...(finances.debtInterest ? [`interest on it cost ${formatMoney("debtInterest", finances.debtInterest.latest.value)}`] : []),
          ].join("; "),
          at: null,
        }
      : null,
    "/health": health?.aeWithinFourHours
      ? {
          figure: formatHealth("aeWithinFourHours", health.aeWithinFourHours.latest.value).replace("%", ""),
          unit: "% seen within 4 hours",
          line: [
            `at A&E in England in ${healthPeriod("monthly", health.aeWithinFourHours.latest.period)}, against a standard of ${formatStandard("aeWithinFourHours")}`,
            ...(health.waitingList ? [`${formatHealth("waitingList", health.waitingList.latest.value)} planned treatments waiting`] : []),
            ...(health.ambulanceCategory2 ? [`ambulances reach emergencies in ${formatHealth("ambulanceCategory2", health.ambulanceCategory2.latest.value)}`] : []),
          ].join("; "),
          at: null,
        }
      : null,
    "/parliament":
      seats && commons && commons.government.length > 0
        ? {
            figure: String(commons.governmentSeats),
            unit: `of ${seats.total} seats`,
            line: `held by the government (${commons.government.map((party) => party.name).join(" and ")}) in the House of Commons${
              lastVote ? `; it last voted ${lastVote.ayes} to ${lastVote.noes}` : ""
            }`,
            at: null,
          }
        : null,
  };

  return (
    <Page title={SITE_NAME}>
      <p className="summary">
        The systems a country depends on, drawn from open public data so anyone can see how they are doing.
      </p>
      {noticed.length > 0 && (
        <section className="card noticed">
          <h2>Worth noticing</h2>
          <p className="note">Figures that have just reached a level not seen for at least five years, and interest rates that have just been changed.</p>
          <ul>
            {noticed.map((each) => (
              <li key={each.id}>
                <a href={each.href}>
                  <strong>
                    {each.label}
                    {each.place && <span className="place">{each.place}</span>}
                  </strong>
                  <span>{each.line}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="systems">
        {SYSTEMS.map((system) => {
          const summary = summaries[system.path];
          return (
            <Link key={system.path} to={system.path} className="card system">
              <h2>{system.name}</h2>
              <p className="question">{system.question}</p>
              {summary ? (
                <>
                  <p className="figure">
                    {summary.figure}
                    <span className="unit">{summary.unit}</span>
                  </p>
                  <p className="note">
                    {summary.line}
                    {summary.at && <> · {formatTime(summary.at)}</>}
                  </p>
                </>
              ) : (
                <p className="note">No figures yet.</p>
              )}
              <span className="go">See the detail →</span>
            </Link>
          );
        })}
      </div>
      <SystemStatus status={overview.status} />
      <AutoRefresh />
    </Page>
  );
}
