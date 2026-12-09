import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { columnName, writeXlsx } from "@/core/export/xlsx";

/** Reads every part of the archive back, with the ZIP format itself. */
function parts(data: Buffer): Record<string, string> {
  const found: Record<string, string> = {};
  let offset = 0;
  while (data.readUInt32LE(offset) === 0x04034b50) {
    const size = data.readUInt32LE(offset + 18);
    const nameLength = data.readUInt16LE(offset + 26);
    const name = data.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const start = offset + 30 + nameLength + data.readUInt16LE(offset + 28);
    found[name] = inflateRawSync(data.subarray(start, start + size)).toString("utf8");
    offset = start + size;
  }
  // The central directory follows the files and the archive ends with its record.
  expect(data.readUInt32LE(offset)).toBe(0x02014b50);
  expect(data.readUInt32LE(data.length - 22)).toBe(0x06054b50);
  return found;
}

describe("the Excel writer (lot 22)", () => {
  it("names columns as Excel does", () => {
    expect([0, 25, 26, 51, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AZ", "ZZ", "AAA"]);
  });

  it("writes the parts of a workbook, one sheet each, with numbers and texts", () => {
    const file = parts(
      writeXlsx([
        { name: "Synthèse", rows: [[{ text: "Ventes", bold: true }, { number: "2850000", decimals: 0 }], ["Total", { number: "-12.50", decimals: 2 }]], columnWidths: [20, 12] },
        { name: "Ventes", rows: [["CMD-1"]] },
      ]),
    );

    expect(Object.keys(file)).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]);
    expect(file["xl/workbook.xml"]).toContain('<sheet name="Synthèse" sheetId="1" r:id="rId1"/>');
    expect(file["xl/worksheets/sheet1.xml"]).toContain('<c r="B1" s="2"><v>2850000</v></c>');
    expect(file["xl/worksheets/sheet1.xml"]).toContain('<c r="B2" s="6"><v>-12.50</v></c>');
    expect(file["xl/worksheets/sheet1.xml"]).toContain('<c r="A1" s="1" t="inlineStr">');
    expect(file["xl/styles.xml"]).toContain('formatCode="#,##0.00"');
  });

  it("never writes a formula: a text starting with = stays a text, and markup is escaped", () => {
    const sheet = parts(writeXlsx([{ name: "S", rows: [['=HYPERLINK("http://x")', "<b>&"]] }]))["xl/worksheets/sheet1.xml"] ?? "";

    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain("=HYPERLINK(&quot;http://x&quot;)");
    expect(sheet).toContain("&lt;b&gt;&amp;");
  });

  it("makes sheet names Excel accepts, unique and short", () => {
    const workbook = parts(writeXlsx([{ name: "A/B:C", rows: [] }, { name: "a/b:c", rows: [] }, { name: "x".repeat(40), rows: [] }]))["xl/workbook.xml"] ?? "";

    expect(workbook).toContain('name="A B C"');
    expect(workbook).toContain('name="a b c 2"');
    expect(workbook).toContain(`name="${"x".repeat(31)}"`);
  });

  it("refuses a number that is not a decimal, and gives the same bytes for the same workbook", () => {
    expect(() => writeXlsx([{ name: "S", rows: [[{ number: "1e5", decimals: 0 }]] }])).toThrow(RangeError);
    const sheets = [{ name: "S", rows: [["a", { number: "1", decimals: 0 }]] }];
    expect(writeXlsx(sheets).equals(writeXlsx(sheets))).toBe(true);
  });
});
