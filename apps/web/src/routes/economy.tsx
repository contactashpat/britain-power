import { createFileRoute } from "@tanstack/react-router";
import { About } from "../About";
import { niceTicks } from "../charts/scale";
import { TimeChart } from "../charts/TimeChart";
import { changeLine, formatTick, formatValue, indicatorsById, PAGE_ORDER, periodLabel, realPayGrowth, WORDING, yearTicks, type Indicator } from "../economy";
import { AutoRefresh, Page, SystemStatus, Tile } from "../page";
import { formatDay } from "../parliament";
import { getEconomy } from "../server/api";

const TITLE = "Britain's economy, the latest figures";
const LINE_COLOUR = "#338ced";

export const Route = createFileRoute("/economy")({
  loader: () => getEconomy(),
  head: () => ({ meta: [{ title: TITLE }] }),
  component: Economy,
  errorComponent: () => (
    <Page title={TITLE}>
      <p className="notice">The data service isn't responding. This page will keep retrying.</p>
      <AutoRefresh />
    </Page>
  ),
});

function Economy() {
  const page = Route.useLoaderData();
  const economy = indicatorsById(page.economy);
  const shown = PAGE_ORDER.flatMap((id) => (economy[id] ? [economy[id]] : []));
  const { inflation, bankRate, unemployment, gdpGrowth, wageGrowth, usdPerGbp } = economy;
  const realPay = realPayGrowth(economy);

  return (
    <Page title={TITLE}>
      {shown.length === 0 ? (
        <p className="notice">No figures recorded yet. The first should arrive within a minute.</p>
      ) : (
        <>
          <p className="summary">
            {inflation && (
              <>
                Prices are <strong>{formatValue("inflation", inflation.latest.value)}</strong> higher than a year ago
                {wageGrowth && realPay !== null && (
                  <>
                    {" "}
                    and average pay is up <strong>{formatValue("wageGrowth", wageGrowth.latest.value)}</strong>, so a typical pay
                    packet buys {realPay > 0 ? "a little more" : realPay < 0 ? "a little less" : "about the same"}
                  </>
                )}
                .{" "}
              </>
            )}
            {bankRate && (
              <>
                The Bank of England's interest rate is <strong>{formatValue("bankRate", bankRate.latest.value)}</strong>.{" "}
              </>
            )}
            {gdpGrowth && (
              <>
                The economy {gdpGrowth.latest.value < 0 ? "shrank" : "grew"}{" "}
                <strong>{formatValue("gdpGrowth", Math.abs(gdpGrowth.latest.value))}</strong> in{" "}
                {periodLabel("gdpGrowth", gdpGrowth.latest.period)}.{" "}
              </>
            )}
            <span className="updated">Most of these are measured monthly or quarterly and published weeks later; only the Bank's figures move daily.</span>
          </p>

          <dl className="tiles">
            {inflation && <HeadlineTile indicator={inflation} />}
            {bankRate && <HeadlineTile indicator={bankRate} />}
            {unemployment && <HeadlineTile indicator={unemployment} />}
            {gdpGrowth && <HeadlineTile indicator={gdpGrowth} />}
            {usdPerGbp && <HeadlineTile indicator={usdPerGbp} />}
          </dl>

          <div className="economy-grid">
            {shown.map((indicator) => (
              <Measure key={indicator.id} indicator={indicator} />
            ))}
          </div>

          <h2 className="detail-heading">More detail</h2>
          <div className="detail">
            <section className="card">
              <h2>When the next figures are due</h2>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col">Latest covers</th>
                    <th scope="col">Published</th>
                    <th scope="col">Next</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((indicator) => (
                    <tr key={indicator.id}>
                      <th scope="row">{WORDING[indicator.id].label}</th>
                      <td>{periodLabel(indicator.id, indicator.latest.period)}</td>
                      <td>{indicator.releasedOn ? formatDay(indicator.releasedOn) : indicator.frequency === "daily" ? "Each working day" : "–"}</td>
                      <td>{indicator.nextReleaseOn ? formatDay(indicator.nextReleaseOn) : indicator.frequency === "daily" ? "Next working day" : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section className="card">
              <h2>How these fit together</h2>
              <dl className="glossary">
                <dt>Prices and interest rates</dt>
                <dd>When inflation is above 2%, the Bank of England tends to keep its rate high, which makes borrowing dearer and cools spending. When inflation falls, it can cut.</dd>
                <dt>Pay and prices</dt>
                <dd>If pay rises faster than prices, people are better off; if slower, worse off, even though their pay went up.</dd>
                <dt>Growth and jobs</dt>
                <dd>When the economy grows, firms hire and unemployment tends to fall, usually some months later.</dd>
                <dt>The pound and prices</dt>
                <dd>Much of what Britain imports, including gas and oil, is priced in dollars. A weaker pound pushes prices up.</dd>
              </dl>
            </section>
          </div>
        </>
      )}
      <SystemStatus status={page.status} />
      <AutoRefresh />
    </Page>
  );
}

function HeadlineTile({ indicator }: { indicator: Indicator }) {
  const { label, prefix = "", suffix = "" } = WORDING[indicator.id];
  const value = formatValue(indicator.id, indicator.latest.value);
  return (
    <Tile
      label={`${label} · ${periodLabel(indicator.id, indicator.latest.period)}`}
      value={suffix ? value.slice(0, -suffix.length) : value}
      unit={suffix || (prefix === "$" ? "to the pound" : "")}
    />
  );
}

const time = (period: string) => Date.parse(`${period}T00:00:00Z`);

/** One measure: its newest figure, how that compares, and its history as a line. */
function Measure({ indicator }: { indicator: Indicator }) {
  const { id, latest, yearAgo, history } = indicator;
  const wording = WORDING[id];
  const values = history.map((point) => point.value);
  const times = history.map((point) => time(point.period));
  const change = changeLine(indicator);
  return (
    <section className="card measure">
      <h2>{wording.label}</h2>
      <p className="meaning">{wording.meaning}</p>
      <p className="figure">
        {formatValue(id, latest.value)}
        <span className="unit">{periodLabel(id, latest.period)}</span>
      </p>
      <p className="note">
        {change}
        {change && yearAgo && " · "}
        {yearAgo && <>{formatValue(id, yearAgo.value)} a year earlier</>}
      </p>
      {history.length > 1 && (
        <TimeChart
          times={times}
          series={[{ key: id, label: wording.label, color: LINE_COLOUR, values }]}
          formatValue={(value) => formatValue(id, value)}
          formatTick={(value) => formatTick(id, value)}
          formatMoment={(moment) => periodLabel(id, new Date(moment).toISOString().slice(0, 10))}
          valueTicks={wording.fromZero ? undefined : niceTicks(Math.min(...values), Math.max(...values))}
          timeTicks={yearTicks(times[0]!, times.at(-1)!)}
          height={170}
          legend={false}
          ariaLabel={`Line chart of ${wording.label.toLowerCase()} from ${periodLabel(id, history[0]!.period)} to ${periodLabel(id, latest.period)}`}
        />
      )}
      <About>
        {wording.about} Source: {wording.source}.
        {wording.fromZero ? "" : " The chart's scale does not start at zero, so small moves look bigger than they are."}
      </About>
    </section>
  );
}
