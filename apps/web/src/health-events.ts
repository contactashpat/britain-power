import type { HealthIndicator } from "@britain-power/events";
import type { HistoricEvent } from "./measures";

const WAITS: HealthIndicator[] = ["aeWithinFourHours", "aeTwelveHourWaits", "ambulanceCategory1", "ambulanceCategory2"];
const PLANNED: HealthIndicator[] = ["waitingList", "treatedWithin18Weeks"];

/**
 * Moments that help in reading the health charts. Written by hand, kept
 * short, and limited to events widely agreed to have mattered to the
 * measure they sit on. Oldest first.
 */
export const HEALTH_EVENTS: HistoricEvent<HealthIndicator>[] = [
  {
    date: "2018-01-02",
    label: "Operations postponed in a hard flu winter",
    detail: "During the worst flu season for several years, NHS England told hospitals to put off non-urgent operations for the month to free beds and staff.",
    measures: ["fluAdmissions", ...PLANNED],
  },
  {
    date: "2020-03-23",
    label: "First Covid lockdown",
    detail: "People were told to stay at home. Hospitals had already been asked to postpone planned operations to make room for Covid patients; far fewer people came to A&E, and flu and other winter viruses almost vanished for a year.",
    measures: [...WAITS, ...PLANNED, "fluAdmissions", "rsvAdmissions", "covidPositivity"],
  },
  {
    date: "2021-01-06",
    label: "Third lockdown, winter Covid peak",
    detail: "England entered its third national lockdown as the number of Covid patients in hospital reached its highest of the pandemic, later that month.",
    measures: [...PLANNED, "covidPositivity", "ambulanceCategory2"],
  },
  {
    date: "2021-07-19",
    label: "Most Covid rules end in England",
    detail: "Legal limits on meeting and the requirement to wear masks ended. As people mixed again, viruses that had been held back returned, RSV unusually in summer.",
    measures: ["rsvAdmissions", "fluAdmissions", "covidPositivity"],
  },
  {
    date: "2021-11-27",
    label: "Omicron reaches Britain",
    detail: "The first cases of the Omicron variant were found in Britain. It spread faster than any before it, and large numbers of NHS staff were off sick over the winter.",
    measures: ["covidPositivity", ...WAITS],
  },
  {
    date: "2022-04-01",
    label: "Free Covid tests end",
    detail: "Free testing for the public ended in England. From here the figures mostly reflect tests on people in hospital.",
    measures: ["covidPositivity"],
  },
  {
    date: "2022-07-19",
    label: "Record heat: 40°C",
    detail: "Temperatures passed 40°C in England for the first time. Ambulance services declared their highest level of alert.",
    measures: ["ambulanceCategory1", "ambulanceCategory2"],
  },
  {
    date: "2022-12-21",
    label: "Ambulance strike in a winter of flu and Covid",
    detail: "Ambulance staff in much of England went on strike over pay, days after nurses first did. It came as flu returned strongly alongside Covid, and waits in A&E and for ambulances reached the longest on record.",
    measures: [...WAITS, "fluAdmissions"],
  },
  {
    date: "2023-03-13",
    label: "Junior doctors begin strikes",
    detail: "Junior doctors in England began the first of a series of strikes over pay that ran, on and off, for well over a year. Hundreds of thousands of appointments and operations were rescheduled.",
    measures: PLANNED,
  },
  {
    date: "2024-09-16",
    label: "Junior doctors accept a pay deal",
    detail: "Junior doctors in England voted to accept a pay offer, ending that round of strikes.",
    measures: PLANNED,
  },
];
