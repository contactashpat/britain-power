import type { HistoricEvent } from "../measures";

export const time = (period: string) => Date.parse(`${period}T00:00:00Z`);
export const eventDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** What each numbered pin on the chart above stands for. Nothing when there are no events. */
export function EventList<Id extends string>({ events }: { events: HistoricEvent<Id>[] }) {
  if (events.length === 0) return null;
  return (
    <section className="card">
      <h2>What was happening</h2>
      <ol className="events">
        {events.map((event, index) => (
          <li key={event.date}>
            <span className="number">{index + 1}</span>
            <span>
              <strong>{event.label}</strong> <span className="when">· {eventDay.format(time(event.date))}</span>
            </span>
            <p>{event.detail}</p>
          </li>
        ))}
      </ol>
      <p className="note">
        These mark what was going on at the time. A chart can show that two things happened together; it can't show that one caused the other.
      </p>
    </section>
  );
}
