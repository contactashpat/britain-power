import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import appCss from "../styles.css?url";
import { SITE_NAME, SYSTEMS } from "../systems";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: SITE_NAME },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
  notFoundComponent: () => (
    <main>
      <h1>Page not found</h1>
      <p>
        <Link to="/">Go to the front page</Link>
      </p>
    </main>
  ),
});

function RootComponent() {
  return (
    <RootDocument>
      <header className="site-bar">
        <Link to="/" className="site-name">
          {SITE_NAME}
        </Link>
        <nav aria-label="Systems">
          {SYSTEMS.map((system) => (
            <Link key={system.path} to={system.path} activeProps={{ "aria-current": "page" }}>
              {system.name}
            </Link>
          ))}
        </nav>
      </header>
      <Outlet />
      <footer className="site-foot">
        Built from open public data: Elexon, the Carbon Intensity API, Sheffield Solar, Octopus Energy, UK Power
        Networks, National Gas Transmission, the Environment Agency, the Met Office, Open-Meteo, Energy-Charts (Fraunhofer ISE), the UK Parliament, the Office for National Statistics, the Bank of England, the US Bureau of Labor Statistics, the Federal Reserve Bank of New York, the US Treasury, the OECD, Eurostat, the European Central Bank, the Deutsche Bundesbank, Sveriges Riksbank, Norges Bank, Danmarks Nationalbank, NHS England, the UK Health Security Agency and the government's Renewable Energy Planning Database. Not affiliated with any of them.
      </footer>
    </RootDocument>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
