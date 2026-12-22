/**
 * The systems the site covers, in the order they appear in the top bar and
 * on the home page. Adding a system means adding a page and a line here.
 */
export const SITE_NAME = "How Britain runs";

export const SYSTEMS = [
  { path: "/power", name: "Power", question: "Where is the electricity coming from?" },
] as const;

export type SystemPath = (typeof SYSTEMS)[number]["path"];
