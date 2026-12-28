import type { FinancesIndicator } from "@britain-power/events";
import type { HistoricEvent } from "./measures";

/**
 * Moments that help in reading the public finance charts: written by hand,
 * kept short, and limited to changes that are widely agreed to have moved
 * the measure they sit on. Money measures are twelve-month totals, so the
 * effect of each shows up gradually over the year that follows. Oldest first.
 */
export const FINANCES_EVENTS: HistoricEvent<FinancesIndicator>[] = [
  {
    date: "2008-10-08",
    label: "Banks rescued",
    detail: "At the height of the financial crisis the government put public money into Britain's largest banks. The recession that followed cut tax receipts sharply while spending kept rising.",
    measures: ["borrowing", "debt", "debtShare", "receipts", "spending", "corporationTax", "incomeTax"],
  },
  {
    date: "2008-12-01",
    label: "VAT cut to 15%",
    detail: "The main rate of VAT was cut from 17.5% to 15% for thirteen months to support spending in the recession. It went back to 17.5% in January 2010.",
    measures: ["vat"],
  },
  {
    date: "2010-06-22",
    label: "Emergency Budget",
    detail: "The new coalition government set out several years of spending restraint and tax rises aimed at bringing borrowing down.",
    measures: ["borrowing", "spending", "debtShare", "benefits"],
  },
  {
    date: "2011-01-04",
    label: "VAT rises to 20%",
    detail: "The main rate of VAT went up from 17.5% to 20%, where it has stayed.",
    measures: ["vat", "receipts"],
  },
  {
    date: "2020-03-20",
    label: "Furlough announced",
    detail: "As the first Covid lockdown began, the government said it would pay most of the wages of workers who could not work. With other support for firms and the health service, it led to the highest borrowing since the Second World War.",
    measures: ["borrowing", "debt", "debtShare", "spending", "receipts", "vat", "incomeTax", "nationalInsurance", "corporationTax", "benefits"],
  },
  {
    date: "2022-09-23",
    label: "Mini-budget",
    detail: "The government announced large tax cuts paid for by borrowing. The interest rate investors asked to lend to Britain jumped, and most of the plan was reversed within weeks.",
    measures: ["debtInterest", "borrowing"],
  },
  {
    date: "2022-10-01",
    label: "Energy bills capped",
    detail: "The government began paying part of every household's gas and electricity bill, one of the costliest schemes of recent times. Inflation above 10% was also raising the interest due on the quarter of government debt that is tied to prices.",
    measures: ["spending", "borrowing", "debtInterest", "debt"],
  },
  {
    date: "2023-04-01",
    label: "Corporation tax rises to 25%",
    detail: "The main rate of tax on company profits went up from 19% to 25%, the first rise in almost fifty years.",
    measures: ["corporationTax", "receipts"],
  },
  {
    date: "2024-01-06",
    label: "National insurance cut",
    detail: "The main rate paid by employees was cut from 12% to 10%, and again to 8% that April.",
    measures: ["nationalInsurance"],
  },
  {
    date: "2025-04-06",
    label: "Employers' national insurance rises",
    detail: "The rate employers pay on their workers' wages went up from 13.8% to 15%, and began on lower pay than before.",
    measures: ["nationalInsurance", "receipts"],
  },
];
