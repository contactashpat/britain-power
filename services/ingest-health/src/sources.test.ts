import { healthIndicatorUpdated } from "@britain-power/events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ambulanceFile,
  emergencyFiles,
  emergencyYearPages,
  toAmbulanceUpdates,
  toEmergencyMonth,
  toEmergencyUpdates,
  toWaitingUpdates,
  waitingFile,
} from "./nhs-england.ts";
import { toUkhsaUpdate, UKHSA_SERIES, type UkhsaRow } from "./ukhsa.ts";
import { excelDay, readFirstSheet } from "./xlsx.ts";

// Real files and answers, saved on 26 December 2026 and cut down: the ambulance
// file to two years and one region, the workbook to its sheet, the pages to their links.
const path = (name: string) => new URL(`./fixtures/${name}`, import.meta.url);
const read = (name: string) => readFileSync(path(name), "utf8");
const valid = (data: unknown) => healthIndicatorUpdated.schema.shape.data.safeParse(data).success;
const of = <T extends { indicator: string }>(updates: T[], indicator: string) => updates.find((update) => update.indicator === indicator)!;

describe("toUkhsaUpdate", () => {
  const flu = UKHSA_SERIES.find((series) => series.indicator === "fluAdmissions")!;
  const rows = (JSON.parse(read("ukhsa-flu.json")) as { results: UkhsaRow[] }).results;

  it("reads a real answer, oldest first", () => {
    const update = toUkhsaUpdate(flu, rows)!;
    expect(valid(update)).toBe(true);
    expect(update.frequency).toBe("weekly");
    expect(update.points).toHaveLength(12);
    expect(update.points.at(-1)).toEqual({ period: "2026-12-14", value: 12.6 });
    expect(update.points.map((point) => point.period)).toEqual(update.points.map((point) => point.period).sort());
  });

  it("leaves out other ages, blanks and weeks still filling in", () => {
    const row: UkhsaRow = { age: "all", sex: "all", stratum: "default", date: "2026-12-07", metric_value: 5, in_reporting_delay_period: false };
    const update = toUkhsaUpdate(flu, [
      row,
      { ...row, age: "00-04", metric_value: 50 },
      { ...row, date: "2026-12-14", metric_value: null },
      { ...row, date: "2026-12-21", metric_value: 1, in_reporting_delay_period: true },
    ])!;
    expect(update.points).toEqual([{ period: "2026-12-07", value: 5 }]);
    expect(toUkhsaUpdate(flu, [])).toBeNull();
  });
});

describe("ambulance response times", () => {
  it("finds the file on the page", () => {
    const page = '<a href="https://x/Old-AmbSYS-to-2018-March-revised.csv">old</a><a href="https://x/2026/12/AmbSYS-to-Nov-2026-al53y.csv">new</a>';
    expect(ambulanceFile(page)).toBe("https://x/2026/12/AmbSYS-to-Nov-2026-al53y.csv");
    expect(ambulanceFile("<p>nothing</p>")).toBeNull();
  });

  it("reads England's mean times from a real file, in minutes", () => {
    const updates = toAmbulanceUpdates(read("ambulance.csv"), "2025-06-01");
    expect(updates.every(valid)).toBe(true);
    // 492 and 2,211 seconds in the file.
    expect(of(updates, "ambulanceCategory1").points.at(-1)).toEqual({ period: "2026-11-01", value: 8.2 });
    expect(of(updates, "ambulanceCategory2").points.at(-1)).toEqual({ period: "2026-11-01", value: 36.85 });
    expect(of(updates, "ambulanceCategory1").points[0]!.period).toBe("2025-06-01");
    expect(of(updates, "ambulanceCategory1").points).toHaveLength(18);
  });

  it("skips months with no figure and other organisations", () => {
    const csv = ["Year,Month,Region,Org Code,Org Name,A25,A31", "2026,1,Eng,Eng,England,.,600", "2026,1,Y61,RYC,SOMEWHERE,480,900"].join("\n");
    const updates = toAmbulanceUpdates(csv, "2000-01-01");
    expect(updates).toEqual([{ indicator: "ambulanceCategory2", frequency: "monthly", points: [{ period: "2026-01-01", value: 10 }] }]);
    expect(() => toAmbulanceUpdates("something,else\n1,2", "2000-01-01")).toThrow();
  });
});

describe("A&E waits", () => {
  it("finds the yearly pages, newest first, and the monthly files on one", () => {
    expect(emergencyYearPages(read("emergency-page.html")).map((link) => link.slice(-9))).toEqual(["-2026-27/", "-2025-26/", "-2024-25/"]);
    const files = emergencyFiles(read("emergency-year-page.html"));
    expect(files).toHaveLength(8);
    expect(files[0]).toMatch(/November-2026-CSV-[^/]+\.csv$/);
    expect(files.at(-1)).toMatch(/April-2026/);
    expect(emergencyFiles('<a href="https://x/Monthly-AE-Nov-25-CSV-revised.csv">x</a><a href="https://x/notes.xls">y</a>')).toHaveLength(1);
  });

  it("reads England's totals from a real month, matching NHS England's own figures", () => {
    // Its time series gives 2,470,936 attendances and 62,535 twelve-hour waits for November 2026.
    expect(toEmergencyMonth(read("ae-november-2026.csv"))).toEqual({ period: "2026-11-01", withinFourHours: 73, twelveHourWaits: 62535 });
  });

  it("finds the total line however it is written", () => {
    const header = "Period,Org Code,Parent Org,Org name,A&E attendances Type 1,Attendances over 4hrs Type 1,Patients who have waited 12+ hrs from DTA to admission";
    const first = "MSitAE-JULY-2024,AAH,SOMEWHERE,A HOSPITAL,10,5,1";
    for (const total of ["TOTAL,TOTAL,TOTAL,TOTAL,200,50,7", "Total ,Total ,Total ,Total ,200,50,7", "MSitAE-JULY-2024,TOTAL,TOTAL,TOTAL,200,50,7"]) {
      expect(toEmergencyMonth([header, first, total].join("\r\n"))).toEqual({ period: "2024-07-01", withinFourHours: 50, twelveHourWaits: 7 });
    }
  });

  it("reads the older layout, and names with commas in them", () => {
    const header =
      "Period,Org Code,Parent Org,Org name,Number of A&E attendances Type 1,Number of A&E attendances Type 2,Number of A&E attendances Other A&E Department,Number of attendances over 4hrs Type 1,Number of attendances over 4hrs Type 2,Number of attendances over 4hrs Other A&E Department,Patients who have waited 4-12 hs from DTA to admission,Patients who have waited 12+ hrs from DTA to admission";
    const rows = ['MSitAE-MARCH-2020,RVY,"SOMEWHERE (EAST, WEST)",A HOSPITAL,5000,0,1000,1500,0,0,333,10', "MSitAE-MARCH-2020,ABC,SOMEWHERE,A CLINIC,0,0,2000,0,0,100,0,0"];
    const total = ",,,Total,5000,0,3000,1500,0,100,333,10";
    expect(toEmergencyMonth([header, ...rows, total].join("\r\n"))).toEqual({ period: "2020-03-01", withinFourHours: 80, twelveHourWaits: 10 });
  });

  it("leaves out a busy hospital that sent no four-hour figures, as NHS England does", () => {
    const header = "Period,Org Code,Parent Org,Org name,A&E attendances Type 1,Attendances over 4hrs Type 1,Patients who have waited 12+ hrs from DTA to admission";
    const rows = [
      "MSitAE-MAY-2022,AAA,SOMEWHERE,REPORTS,10000,3000,5",
      "MSitAE-MAY-2022,BBB,SOMEWHERE,ON TRIAL,20000,0,9",
      // A small unit that really did see everyone in time still counts.
      "MSitAE-MAY-2022,CCC,SOMEWHERE,SMALL UNIT,500,0,0",
    ];
    const month = toEmergencyMonth([header, ...rows, "TOTAL,TOTAL,TOTAL,TOTAL,30500,3000,14"].join("\n"))!;
    expect(month.withinFourHours).toBe(71.4);
    // Twelve-hour waits are counted for every hospital.
    expect(month.twelveHourWaits).toBe(14);
  });

  it("says when a file is something else", () => {
    expect(toEmergencyMonth("<html>not found</html>")).toBeNull();
    expect(toEmergencyMonth("Period,Org Code\nMSitAE-MAY-2026,AAH")).toBeNull();
  });

  it("keeps the first account of each month", () => {
    const updates = toEmergencyUpdates([
      { period: "2026-11-01", withinFourHours: 73, twelveHourWaits: 10 },
      { period: "2026-10-01", withinFourHours: 74, twelveHourWaits: 9 },
      { period: "2026-10-01", withinFourHours: 1, twelveHourWaits: 1 },
    ]);
    expect(updates.every(valid)).toBe(true);
    expect(of(updates, "aeWithinFourHours").points).toEqual([
      { period: "2026-10-01", value: 74 },
      { period: "2026-11-01", value: 73 },
    ]);
    expect(toEmergencyUpdates([])).toEqual([]);
  });
});

describe("the waiting list", () => {
  const rows = readFirstSheet(readFileSync(path("rtt-overview.xlsx")));

  it("reads cells out of a real workbook", () => {
    expect(rows.find((row) => row.number === 4)!.cells.B).toBe("Period: April 2007 to October 2026");
    expect(excelDay(39173)).toBe("2007-04-01");
    expect(excelDay(Number.NaN)).toBeNull();
  });

  it("finds the workbook on the page", () => {
    expect(waitingFile('<a href="https://x/RTT-Overview-Timeseries-Including-Estimates-Oct26-XLS-140K-OxlPCI.xlsx">x</a>')).toMatch(/Oct26/);
    expect(waitingFile('<a href="https://x/other.xlsx">x</a>')).toBeNull();
  });

  it("reads the list's size and the share within 18 weeks", () => {
    const updates = toWaitingUpdates(rows, "2012-01-01");
    expect(updates.every(valid)).toBe(true);
    const list = of(updates, "waitingList").points;
    const share = of(updates, "treatedWithin18Weeks").points;
    expect(list[0]!.period).toBe("2012-01-01");
    expect(list.at(-1)!.period).toBe("2026-10-01");
    expect(list).toHaveLength(178);
    // 7,396,728 people in the sheet.
    expect(list.at(-1)!.value).toBe(7.397);
    expect(share.at(-1)!.value).toBe(65.8);
    // February 2024 is typed as "* Feb-24" in the sheet.
    expect(share.find((point) => point.period === "2024-02-01")!.value).toBe(57.6);
  });

  it("refuses a sheet laid out some other way", () => {
    expect(() => toWaitingUpdates([{ number: 1, cells: { A: "hello" } }], "2000-01-01")).toThrow();
  });
});
