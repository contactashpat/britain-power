import { createFileRoute, Link } from "@tanstack/react-router";
import { changeLine, formatStandard, formatValue, indicatorsById, meetsStandard, PAGE_ORDER, periodLabel, WORDING, formatTick, type Indicator } from "../health";
import { MeasureCard } from "../MeasureCard";
import { AutoRefresh, Page, SystemStatus, Tile } from "../page";
import { getHealth } from "../server/api";

const TITLE = "England's health service, the latest figures";

export const Route = createFileRoute("/health")({
  loader: () => getHealth(),
  head: () => ({ meta: [{ title: TITLE }] }),
  component: Health,
  errorComponent: () => (
    <Page title={TITLE}>
      <p className="notice">The data service isn't responding. This page will keep retrying.</p>
      <AutoRefresh />
    </Page>
  ),
});

function Health() {
  const page = Route.useLoaderData();
  const health = indicatorsById(page.health);
  const shown = PAGE_ORDER.flatMap((id) => (health[id] ? [health[id]] : []));
  const withStandard = shown.filter((indicator) => WORDING[indicator.id].standard);
  const { aeWithinFourHours, ambulanceCategory2, waitingList, treatedWithin18Weeks, fluAdmissions } = health;

  return (
    <Page title={TITLE}>
      {shown.length === 0 ? (
        <p className="notice">No figures recorded yet. The first should arrive within a few minutes.</p>
      ) : (
        <>
          <p className="summary">
            {aeWithinFourHours && (
              <>
                <strong>{formatValue("aeWithinFourHours", aeWithinFourHours.latest.value)}</strong> of people who went to A&E in{" "}
                {periodLabel("monthly", aeWithinFourHours.latest.period)} were dealt with inside four hours; the standard is{" "}
                {formatStandard("aeWithinFourHours")}.{" "}
              </>
            )}
            {ambulanceCategory2 && (
              <>
                An ambulance took <strong>{formatValue("ambulanceCategory2", ambulanceCategory2.latest.value)}</strong> on average to reach an
                emergency such as a stroke.{" "}
              </>
            )}
            {waitingList && (
              <>
                <strong>{formatValue("waitingList", waitingList.latest.value)}</strong> planned treatments are waiting to start.{" "}
              </>
            )}
            <span className="updated wraps">
              Figures are for England: health is run separately in Scotland, Wales and Northern Ireland. The NHS figures are monthly and
              published about six weeks later; illness levels are weekly.
            </span>
          </p>

          <dl className="tiles">
            {aeWithinFourHours && <HeadlineTile indicator={aeWithinFourHours} label="A&E within 4 hours" />}
            {ambulanceCategory2 && <HeadlineTile indicator={ambulanceCategory2} label="Ambulance to an emergency" />}
            {waitingList && <HeadlineTile indicator={waitingList} label="Waiting list" />}
            {treatedWithin18Weeks && <HeadlineTile indicator={treatedWithin18Weeks} label="Waiting under 18 weeks" />}
            {fluAdmissions && <HeadlineTile indicator={fluAdmissions} label="Flu admissions per 100,000" />}
          </dl>

          <p className="compare-link">
            <Link to="/health/compare">See these side by side, with what was happening at the time →</Link>
          </p>

          <div className="measure-grid">
            {shown.map((indicator) => (
              <Measure key={indicator.id} indicator={indicator} />
            ))}
          </div>

          <h2 className="detail-heading">More detail</h2>
          <div className="detail">
            {withStandard.length > 0 && (
              <section className="card">
                <h2>Against the standards</h2>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Measure</th>
                      <th scope="col">Latest</th>
                      <th scope="col">Standard</th>
                      <th scope="col">Met?</th>
                    </tr>
                  </thead>
                  <tbody>
                    {withStandard.map((indicator) => (
                      <tr key={indicator.id}>
                        <th scope="row">{WORDING[indicator.id].label}</th>
                        <td>{formatValue(indicator.id, indicator.latest.value)}</td>
                        <td>
                          {WORDING[indicator.id].standard!.atLeast ? "at least " : "at most "}
                          {formatStandard(indicator.id)}
                        </td>
                        <td>{meetsStandard(indicator) ? "Yes" : "No"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="note">
                  These are the long-standing standards. Governments also set easier interim goals from year to year, which are not shown.
                </p>
              </section>
            )}
            <section className="card">
              <h2>How these fit together</h2>
              <dl className="glossary">
                <dt>Beds and A&E</dt>
                <dd>When wards are full, patients who need a bed wait in A&E, so A&E fills up and everyone there waits longer.</dd>
                <dt>A&E and ambulances</dt>
                <dd>When A&E is full, ambulances queue outside to hand patients over, and can't answer the next call. Response times rise.</dd>
                <dt>Winter</dt>
                <dd>Flu, RSV and Covid put more people in hospital at the same moment, so every wait above tends to be worst from December to February.</dd>
                <dt>Emergencies and planned care</dt>
                <dd>Beds and staff taken up by emergencies can't be used for planned operations, so a hard winter slows the waiting list too.</dd>
              </dl>
            </section>
          </div>
          <p className="note">In an emergency call 999. For urgent advice that isn't life-threatening, call 111.</p>
        </>
      )}
      <SystemStatus status={page.status} />
      <AutoRefresh />
    </Page>
  );
}

function HeadlineTile({ indicator, label }: { indicator: Indicator; label: string }) {
  const value = formatValue(indicator.id, indicator.latest.value);
  // "73.0%" and "7.40 million" split into a number and its unit; times stay whole.
  const [, number, unit] = /^([\d.,]+)\s*(%|million)?$/.exec(value) ?? [null, value, ""];
  return <Tile label={`${label} · ${periodLabel(indicator.frequency, indicator.latest.period)}`} value={number ?? value} unit={unit ?? ""} />;
}

/** One measure: its newest figure, how that compares, and its history as a line. */
function Measure({ indicator }: { indicator: Indicator }) {
  const { id, frequency, latest, yearAgo, history } = indicator;
  const wording = WORDING[id];
  const change = changeLine(indicator);
  const standard = formatStandard(id);
  return (
    <MeasureCard
      label={wording.label}
      meaning={wording.meaning}
      figure={formatValue(id, latest.value)}
      period={periodLabel(frequency, latest.period)}
      note={
        <>
          {change}
          {change && yearAgo && " · "}
          {yearAgo && <>{formatValue(id, yearAgo.value)} a year earlier</>}
          {standard && <> · standard {standard}</>}
        </>
      }
      history={history}
      formatValue={(value) => formatValue(id, value)}
      formatTick={(value) => formatTick(id, value)}
      formatPeriod={(period) => periodLabel(frequency, period)}
      fromZero={wording.fromZero}
      footer={
        <Link className="history-link" to="/health/$indicator" params={{ indicator: id }}>
          See the full history →
        </Link>
      }
    >
      {wording.about} Source: {wording.source}.
    </MeasureCard>
  );
}
