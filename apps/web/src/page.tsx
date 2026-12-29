import type { Status } from "@britain-power/api-contract";
import { useRouter } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

/** What every page of the site is built from. */

const REFRESH_INTERVAL_MS = 60_000;

export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  );
}

/** Re-runs the page's loader on an interval, so the page keeps up on its own. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => void router.invalidate(), REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

export function Warnings({ warnings }: { warnings: string[] }) {
  return warnings.map((warning) => (
    <p key={warning} className="warning" role="status">
      <span aria-hidden="true">⚠</span> {warning}
    </p>
  ));
}

export function Tile({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="tile">
      <dt>{label}</dt>
      <dd>
        {value}
        <span className="unit">{unit}</span>
      </dd>
    </div>
  );
}

const SERVICE_LABELS: Record<string, string> = {
  "ingest-generation": "Fuel mix reader",
  "ingest-market": "Price and carbon reader",
  "ingest-outages": "Power cut reader",
  "ingest-gas": "Gas reader",
  "ingest-water": "Flood and river reader",
  "ingest-weather": "Weather reader",
  "ingest-europe": "Europe reader",
  "ingest-parliament": "Parliament reader",
  "ingest-economy": "Economy reader",
  "ingest-health": "Health reader",
  "ingest-finances": "Public finances reader",
  "ingest-economy-us": "US economy reader",
  "ingest-economy-eu": "Euro area economy reader",
  highlights: "Highlight spotter",
  recorder: "Recorder",
  api: "Data service",
};
const STATE_LABELS: Record<Status["services"][number]["state"], string> = {
  up: "Running",
  degraded: "Running with problems",
  down: "Not responding",
  unknown: "Checking",
};

/** Which of the services behind the site are running. State is given in words, not colour alone. */
export function SystemStatus({ status }: { status: Status | null }) {
  return (
    <section className="card">
      <h2>Behind the scenes</h2>
      {status ? (
        <ul className="services">
          {status.services.map((service) => (
            <li key={service.name}>
              <span className={`state ${service.state}`} aria-hidden="true" />
              <span>{SERVICE_LABELS[service.name] ?? service.name}</span>
              <span className="state-label">{STATE_LABELS[service.state]}</span>
              {service.problems.map((problem) => (
                <span key={problem} className="problem">
                  {problem}
                </span>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <p className="note">The data service can't be reached, so the state of the others is unknown.</p>
      )}
    </section>
  );
}
