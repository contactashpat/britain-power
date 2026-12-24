import { createFileRoute } from "@tanstack/react-router";
import { About } from "../About";
import { Hemicycle } from "../charts/Hemicycle";
import { formatPercent } from "../format";
import { AutoRefresh, Page, SystemStatus, Tile } from "../page";
import {
  balance,
  billPlace,
  dayOf,
  formatCount,
  formatDay,
  formatMoment,
  NO_PARTY_COLOUR,
  OUTCOME_LABELS,
  outcomeOf,
} from "../parliament";
import { getParliament, type ParliamentPage } from "../server/api";

const TITLE = "Parliament, today";

export const Route = createFileRoute("/parliament")({
  loader: () => getParliament(),
  head: () => ({ meta: [{ title: TITLE }] }),
  component: Parliament,
  errorComponent: () => (
    <Page title={TITLE}>
      <p className="notice">The data service isn't responding. This page will keep retrying.</p>
      <AutoRefresh />
    </Page>
  ),
});

const ROLE_LABELS = { government: "Government", opposition: "Official opposition", other: "" } as const;
const outside = { target: "_blank", rel: "noreferrer" } as const;

function Parliament() {
  const page = Route.useLoaderData();
  return (
    <Page title={TITLE}>
      {page.parliament.seats ? (
        <Board page={page} seats={page.parliament.seats} />
      ) : (
        <p className="notice">Nothing recorded yet. The first figures should arrive within a minute.</p>
      )}
      <SystemStatus status={page.status} />
      <AutoRefresh />
    </Page>
  );
}

function Board({ page, seats }: { page: ParliamentPage; seats: NonNullable<ParliamentPage["parliament"]["seats"]> }) {
  const { divisions, bills, petitions, nextSitting } = page.parliament;
  const commons = balance(seats);
  const governing = commons.government.map((party) => party.name).join(" and ");
  const lastVote = divisions[0];
  const topPetition = petitions.items[0];
  const today = dayOf(page.asOf);
  const sittingToday = nextSitting?.date === today;

  return (
    <>
      <p className="summary">
        {commons.government.length > 0 ? (
          <>
            The government ({governing}) holds <strong>{commons.governmentSeats}</strong> of the{" "}
            <strong>{seats.total}</strong> seats in the House of Commons,{" "}
            {commons.majority > 0 ? (
              <>
                <strong>{commons.majority}</strong> more than every other party put together.
              </>
            ) : (
              <>
                <strong>{Math.abs(commons.majority)}</strong> fewer than the other parties put together.
              </>
            )}
          </>
        ) : (
          <>
            The House of Commons has <strong>{seats.total}</strong> seats.
          </>
        )}{" "}
        <span className="updated">
          {lastVote && <>MPs last voted on {formatMoment(lastVote.heldAt)}. </>}
          {nextSitting
            ? sittingToday
              ? "The Commons is sitting today."
              : `The Commons next sits on ${formatDay(nextSitting.date)}.`
            : "No sitting is in the diary for the next three weeks."}
        </span>
      </p>

      <dl className="tiles">
        <Tile label={`Government${governing ? ` · ${governing}` : ""}`} value={String(commons.governmentSeats)} unit={`of ${seats.total} seats`} />
        <Tile label="Needed to outvote the rest" value={String(commons.needed)} unit="seats" />
        <Tile label={commons.majority >= 0 ? "Government majority" : "Government short by"} value={String(Math.abs(commons.majority))} unit="seats" />
        {lastVote && (
          <Tile label={`Latest vote · ${OUTCOME_LABELS[outcomeOf(lastVote)].toLowerCase()}`} value={`${lastVote.ayes}–${lastVote.noes}`} unit="ayes to noes" />
        )}
        {topPetition && <Tile label="Most-signed open petition" value={formatCount(topPetition.signatures)} unit="signatures" />}
      </dl>

      <div className="board parliament-board">
        <section className="card area-flow">
          <h2>How MPs have voted lately</h2>
          <div className="card-body">
            {divisions.length > 0 ? (
              <ul className="votes">
                {divisions.map((division) => {
                  const outcome = outcomeOf(division);
                  return (
                    <li key={division.id}>
                      <a href={`https://votes.parliament.uk/votes/commons/division/${division.id}`} {...outside}>
                        {division.title}
                      </a>
                      <div
                        className="vote-bar"
                        role="img"
                        aria-label={`${division.ayes} ayes, ${division.noes} noes`}
                      >
                        <span className="ayes" style={{ flexGrow: division.ayes }} />
                        <span className="noes" style={{ flexGrow: division.noes }} />
                      </div>
                      <p className="vote-line">
                        <span>
                          <span className="swatch ayes" /> Ayes <strong>{division.ayes}</strong>
                        </span>
                        <span>
                          <span className="swatch noes" /> Noes <strong>{division.noes}</strong>
                        </span>
                        <span className={`outcome ${outcome}`}>{OUTCOME_LABELS[outcome]}</span>
                        <span className="when">{formatMoment(division.heldAt)}</span>
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="notice">No votes recorded yet.</p>
            )}
          </div>
          <About>
            From the UK Parliament's Commons Votes service. A vote here is a "division": MPs walk through one of two
            lobbies, Aye or No, and are counted. Most decisions are made without one, by MPs calling out, so these are
            the questions that were contested. Small totals usually mean one side chose not to take part.
          </About>
        </section>

        <section className="card area-map">
          <h2>Who holds the seats in the House of Commons</h2>
          <Hemicycle seats={seats} />
          <About>
            From the UK Parliament's Members service, for {formatDay(seats.asOf)}, in the colours Parliament uses for
            each party. The government's seats are drawn on the left, then the other parties from largest to
            smallest. This is a picture of the numbers, not the room: the real chamber has two sides facing each
            other. In practice the government's majority in votes is a little different from the plain arithmetic,
            because the Speaker does not vote and some MPs do not take their seats.
          </About>
        </section>

        <div className="area-side">
          <section className="card">
            <h2>Proposed laws on the move</h2>
            <div className="card-body">
              <ul className="bills">
                {bills.map((bill) => (
                  <li key={bill.id}>
                    <a href={`https://bills.parliament.uk/bills/${bill.id}`} {...outside}>
                      {bill.title}
                    </a>
                    <p>
                      {billPlace(bill)}
                      {bill.nextSitting && <> · next on {formatDay(bill.nextSitting)}</>}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          <section className="card">
            <h2>{nextSitting ? `In the Commons ${sittingToday ? "today" : `on ${formatDay(nextSitting.date)}`}` : "Next in the Commons"}</h2>
            <div className="card-body">
              {nextSitting ? (
                <Sitting items={nextSitting.items} />
              ) : (
                <p className="notice">Nothing in the diary for the next three weeks. Parliament may be in recess.</p>
              )}
            </div>
          </section>
        </div>

        <section className="card area-mix">
          <h2>Petitions the public has signed most</h2>
          <div className="card-body">
            <ol className="petitions">
              {petitions.items.slice(0, 5).map((petition) => (
                <li key={petition.id}>
                  <strong>{formatCount(petition.signatures)}</strong>
                  <a href={`https://petition.parliament.uk/petitions/${petition.id}`} {...outside}>
                    {petition.action}
                  </a>
                </li>
              ))}
            </ol>
            {petitions.items.length === 0 && <p className="notice">No recent list of petitions.</p>}
          </div>
        </section>
      </div>

      <h2 className="detail-heading">More detail</h2>
      <div className="detail parliament-detail">
        <section className="card">
          <h2>Parties in the Commons</h2>
          <table className="entries">
            <thead>
              <tr>
                <th scope="col">Party</th>
                <th scope="col" className="num">Seats</th>
                <th scope="col" className="num">Share</th>
                <th scope="col">Role</th>
              </tr>
            </thead>
            <tbody>
              {seats.parties.map((party) => (
                <tr key={party.id}>
                  <th scope="row">
                    <span className="swatch round" style={{ background: party.colour ?? NO_PARTY_COLOUR }} />
                    {party.name}
                  </th>
                  <td className="num">{party.seats}</td>
                  <td className="num">{formatPercent(party.seats / seats.total)}%</td>
                  <td>{ROLE_LABELS[party.role]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card">
          <h2>Open petitions with the most signatures</h2>
          {petitions.items.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th scope="col">Asks Parliament to</th>
                  <th scope="col" className="num">Signatures</th>
                  <th scope="col">What has happened</th>
                </tr>
              </thead>
              <tbody>
                {petitions.items.map((petition) => (
                  <tr key={petition.id}>
                    <th scope="row">
                      <a href={`https://petition.parliament.uk/petitions/${petition.id}`} {...outside}>
                        {petition.action}
                      </a>
                    </th>
                    <td className="num">{formatCount(petition.signatures)}</td>
                    <td>
                      {petition.debateOn
                        ? `${petition.debateOn < today ? "Debated" : "Debate due"} ${formatDay(petition.debateOn)}`
                        : petition.governmentResponded
                          ? "Government has replied"
                          : "Waiting"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="notice">No recent list of petitions.</p>
          )}
          <About>
            From the UK Government and Parliament petitions site. Anyone resident in the UK can start or sign one. At
            10,000 signatures the government replies; at 100,000 it is considered for a debate. Only petitions still
            open for signing are listed.
          </About>
        </section>

        <section className="card">
          <h2>The words on this page</h2>
          <dl className="glossary">
            <dt>House of Commons</dt>
            <dd>The elected half of Parliament: {seats.total} MPs, one for each constituency. The government is formed by whoever can win votes here.</dd>
            <dt>House of Lords</dt>
            <dd>The unelected half. It examines and amends proposed laws but cannot block them for good.</dd>
            <dt>Bill</dt>
            <dd>
              A proposed law. It goes through the same stages in both Houses (first reading, second reading, committee,
              report, third reading) and becomes an Act, the law, at Royal Assent.
            </dd>
            <dt>Division</dt>
            <dd>A counted vote. "Ayes" are for the question, "Noes" against.</dd>
            <dt>Westminster Hall</dt>
            <dd>A second, smaller debating room where MPs raise local and specialist subjects. No votes are held there.</dd>
            <dt>Recess</dt>
            <dd>A break when neither House sits, such as over Christmas and in the summer.</dd>
          </dl>
        </section>
      </div>
    </>
  );
}

type SittingItems = NonNullable<ParliamentPage["parliament"]["nextSitting"]>["items"];

/** One day's business, room by room, in the order it is due to be taken. */
function Sitting({ items }: { items: SittingItems }) {
  const places = [...new Set(items.map((item) => item.place))];
  return places.map((place) => (
    <div key={place} className="sitting">
      <h3>{place}</h3>
      <ol>
        {items
          .filter((item) => item.place === place)
          .map((item) => (
            <li key={item.id}>
              <span className="time">{item.startTime ?? "then"}</span>
              <span>
                {item.title}
                {item.kind !== item.title && <span className="kind"> · {item.kind}</span>}
              </span>
            </li>
          ))}
      </ol>
    </div>
  ));
}
