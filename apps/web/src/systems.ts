/**
 * The systems the site covers, in the order they appear in the top bar and
 * on the home page. Adding a system means adding a page and a line here.
 */
export const SITE_NAME = "How Britain runs";

export const SYSTEMS = [
  { path: "/power", name: "Power", question: "Where is the electricity coming from?" },
  { path: "/gas", name: "Gas", question: "Where is the gas coming from, and how full are the stores?" },
  { path: "/water", name: "Water", question: "Is anywhere flooding, how high are the rivers, and what is the weather doing?" },
  { path: "/europe", name: "Europe", question: "How is each country making its electricity?" },
  { path: "/economy", name: "Economy", question: "Are prices rising, is there work, and what does borrowing cost?" },
  { path: "/finances", name: "Public money", question: "What does the state take in, spend, borrow and owe?" },
  { path: "/health", name: "Health", question: "How long are people waiting for care, and what is going round?" },
  { path: "/parliament", name: "Parliament", question: "Who holds the seats, and what is Parliament deciding?" },
] as const;

export type SystemPath = (typeof SYSTEMS)[number]["path"];
