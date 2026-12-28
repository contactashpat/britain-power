import { createFileRoute, Link } from "@tanstack/react-router";
import { changeLine, formatTick, formatValue, indicatorsById, PAGE_ORDER, periodLabel, shareOf, TAXES, WORDING, type Indicator } from "../finances";
import { MeasureCard } from "../MeasureCard";
import { AutoRefresh, Page, SystemStatus, Tile } from "../page";
import { getFinances } from "../server/api";

const TITLE = "The UK's public money, the latest figures";

export const Route = createFileRoute("/finances")({
  loader: () => getFinances(),
  head: () => ({ meta: [{ title: TITLE }] }),
  component: Finances,
  errorComponent: () => (
    <Page title={TITLE}>
      <p className="notice">The data service isn't responding. This page will keep retrying.</p>
      <AutoRefresh />
    </Page>
  ),
});

const percent = (share: number) => `${Math.round(share * 100)}%`;

function Finances() {
  const page = Route.useLoaderData();
  const finances = indicatorsById(page.finances);
  const shown = PAGE_ORDER.flatMap((id) => (finances[id] ? [finances[id]] : []));
  const { borrowing, debt, debtShare, receipts, spending, debtInterest, benefits } = finances;
  // What each line is of the whole, where both are for the same month.
  const ofReceipts = TAXES.flatMap((id) => {
    const share = shareOf(finances[id], receipts);
    return share === null ? [] : [{ indicator: finances[id]!, share }];
  });
  const ofSpending = [benefits, debtInterest].flatMap((indicator) => {
    const share = shareOf(indicator, spending);
    return indicator && share !== null ? [{ indicator, share }] : [];
  });
  const next = shown[0]?.nextReleaseOn;

  return (
    <Page title={TITLE}>
      {shown.length === 0 ? (
        <p className="notice">No figures recorded yet. The first should arrive within a few minutes.</p>
      ) : (
        <>
          <p className="summary">
            {receipts && spending && (
              <>
                In {periodLabel("receipts", receipts.latest.period)} the state took in <strong>{formatValue("receipts", receipts.latest.value)}</strong>{" "}
                and spent <strong>{formatValue("spending", spending.latest.value)}</strong>.{" "}
              </>
            )}
            {borrowing && (
              <>
                It borrowed <strong>{formatValue("borrowing", borrowing.latest.value)}</strong> to cover the gap.{" "}
              </>
            )}
            {debt && debtShare && (
              <>
                In all it owes <strong>{formatValue("debt", debt.latest.value)}</strong>, which is{" "}
                {formatValue("debtShare", debtShare.latest.value)} of what the economy produces in a year.{" "}
              </>
            )}
            <span className="updated wraps">
              Figures are for the whole UK and are published monthly, about three weeks after the month ends, then revised.
              {next && <> The next are due on {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${next}T00:00:00Z`))}.</>}
            </span>
          </p>

          <dl className="tiles">
            {receipts && <MoneyTile indicator={receipts} label="Coming in" />}
            {spending && <MoneyTile indicator={spending} label="Going out" />}
            {borrowing && <MoneyTile indicator={borrowing} label="Borrowed" />}
            {debtInterest && <MoneyTile indicator={debtInterest} label="Interest on the debt" />}
            {debtShare && <Tile label="Debt against the economy" value={debtShare.latest.value.toFixed(1)} unit="%" />}
          </dl>

          <p className="compare-link">
            <Link to="/finances/compare">See these side by side, with what was happening at the time →</Link>
          </p>

          <div className="measure-grid">
            {shown.map((indicator) => (
              <Measure key={indicator.id} indicator={indicator} />
            ))}
          </div>

          <h2 className="detail-heading">More detail</h2>
          <div className="detail">
            {(ofReceipts.length > 0 || ofSpending.length > 0) && (
              <section className="card">
                <h2>Out of every £100</h2>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Line</th>
                      <th scope="col">Over twelve months</th>
                      <th scope="col">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ofReceipts.map(({ indicator, share }) => (
                      <tr key={indicator.id}>
                        <th scope="row">{WORDING[indicator.id].label}</th>
                        <td>{formatValue(indicator.id, indicator.latest.value)}</td>
                        <td>{percent(share)} of what comes in</td>
                      </tr>
                    ))}
                    {ofSpending.map(({ indicator, share }) => (
                      <tr key={indicator.id}>
                        <th scope="row">{WORDING[indicator.id].label}</th>
                        <td>{formatValue(indicator.id, indicator.latest.value)}</td>
                        <td>{percent(share)} of what goes out</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="note">
                  The rest comes from smaller taxes such as council tax, business rates and fuel duty, and goes on public services such as health,
                  schools and defence, which the monthly figures don't break down.
                </p>
              </section>
            )}
            <section className="card">
              <h2>Words on this page</h2>
              <dl className="glossary">
                <dt>Borrowing and debt</dt>
                <dd>Borrowing (the deficit) is the gap in one year. Debt is all the past years' gaps added up. Borrowing can fall while debt still rises.</dd>
                <dt>Over twelve months</dt>
                <dd>
                  Money arrives unevenly: January brings a rush of self-assessed tax and often a surplus. So each figure here adds up the twelve months
                  to that date, which lets any month be compared with any other.
                </dd>
                <dt>Not adjusted for prices</dt>
                <dd>Amounts are in the pounds of their day. Over long stretches, debt against the economy is the fairer comparison.</dd>
                <dt>The public sector</dt>
                <dd>Central government, councils and public bodies together, leaving out the banks the state took over in 2008.</dd>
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

/** "£1.28 trillion" as a tile: the number large, the unit beside it. */
function MoneyTile({ indicator, label }: { indicator: Indicator; label: string }) {
  const [, number, unit] = /^(−?£[\d.,]+) (billion|trillion)$/.exec(formatValue(indicator.id, indicator.latest.value)) ?? [];
  return <Tile label={`${label} · ${periodLabel(indicator.id, indicator.latest.period)}`} value={number ?? formatValue(indicator.id, indicator.latest.value)} unit={unit ?? ""} />;
}

/** One measure: its newest figure, how that compares, and its history as a line. */
function Measure({ indicator }: { indicator: Indicator }) {
  const { id, latest, history } = indicator;
  const wording = WORDING[id];
  return (
    <MeasureCard
      label={wording.label}
      meaning={wording.meaning}
      figure={formatValue(id, latest.value)}
      period={periodLabel(id, latest.period)}
      note={changeLine(indicator)}
      history={history}
      formatValue={(value) => formatValue(id, value)}
      formatTick={(value) => formatTick(id, value)}
      formatPeriod={(period) => periodLabel(id, period)}
      fromZero={wording.fromZero}
      footer={
        <Link className="history-link" to="/finances/$indicator" params={{ indicator: id }}>
          See the full history →
        </Link>
      }
    >
      {wording.about} Source: {wording.source}.
    </MeasureCard>
  );
}
