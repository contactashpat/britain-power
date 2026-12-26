import { strFromU8, unzipSync } from "fflate";

/** One row of a sheet: its number as Excel shows it, and its filled cells by column letter. */
export interface SheetRow {
  number: number;
  cells: Record<string, string>;
}

const SHEET = "xl/worksheets/sheet1.xml";
const STRINGS = "xl/sharedStrings.xml";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (text: string) =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name] ?? whole;
    const code = name[1]?.toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return Number.isInteger(code) ? String.fromCodePoint(code) : whole;
  });

/** The text inside every <t> of a fragment, joined: a string cell can be split into styled runs. */
const textOf = (xml: string) => decode([...xml.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((match) => match[1]).join(""));

/**
 * The first sheet of an .xlsx workbook, as text. An .xlsx file is a zip of
 * XML files; this reads just enough of them to get cell values out, which is
 * all a published table of figures needs. Dates come out as Excel's day
 * numbers, formulas as their last calculated value.
 */
export function readFirstSheet(workbook: Uint8Array): SheetRow[] {
  const files = unzipSync(workbook, { filter: (file) => file.name === SHEET || file.name === STRINGS });
  const sheet = files[SHEET];
  if (!sheet) throw new Error("the workbook has no first sheet");
  const strings = files[STRINGS] ? [...strFromU8(files[STRINGS]).matchAll(/<si>(.*?)<\/si>/gs)].map((match) => textOf(match[1]!)) : [];

  const rows: SheetRow[] = [];
  for (const [, number, body] of strFromU8(sheet).matchAll(/<row [^>]*?r="(\d+)"[^>]*>(.*?)<\/row>/gs)) {
    const cells: Record<string, string> = {};
    for (const [, column, attributes, inner = ""] of body!.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      const value = /<v>([^<]*)<\/v>/.exec(inner)?.[1];
      if (/t="inlineStr"/.test(attributes!)) cells[column!] = textOf(inner);
      else if (value === undefined) continue;
      else cells[column!] = /t="s"/.test(attributes!) ? (strings[Number(value)] ?? "") : decode(value);
    }
    rows.push({ number: Number(number), cells });
  }
  return rows;
}

/** Excel counts days from the end of 1899: day 39173 is 1 April 2007. */
export function excelDay(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000).toISOString().slice(0, 10);
}
