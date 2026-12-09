import PDFDocument from "pdfkit";

/**
 * What a document shows, already worded in its language (lot 20). It is
 * stored with the document: a regeneration renders this, never today's data.
 */
export type DocumentContent = {
  brand: string;
  title: string;
  /** The instant of first issue, ISO 8601: the date written in the file's metadata. */
  issuedAtIso: string;
  /** Lines under the title: the operation, its reference, its dates. */
  meta: [string, string][];
  /** Up to two boxes side by side: the customer, the seller. */
  parties: { title: string; lines: string[] }[];
  blocks: DocumentBlock[];
  /** The notice at the end, such as "This document is not an invoice." */
  notice: string;
  labels: { page: string; of: string; version: string; reference: string };
};

/** What identifies one issued file: its own reference and version. A reissue keeps the content and changes these. */
export type DocumentStamp = { reference: string; version?: number };

export type DocumentBlock =
  | { kind: "rows"; title: string; rows: [string, string][] }
  | { kind: "text"; title: string; text: string }
  | {
      kind: "table";
      title: string;
      columns: { label: string; width: number; align?: "left" | "right" }[];
      rows: string[][];
      totals?: [string, string][];
    };

/** Colours of the brand (DC-07); no logo is drawn. */
const NAVY = "#02122C";
const BLUE = "#0187CE";
const ORANGE = "#DD7C02";
const SOFT = "#F0F6FA";
const GREY = "#4A5568";

const MARGIN = 50;
const HEADER = 56;
const FOOTER = 40;

/** Characters of the standard PDF fonts (Windows-1252), beyond Latin-1. */
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** Narrow and thin spaces (French thousands, before a colon) and the non-breaking space the fonts have. */
const NARROW_SPACES = new RegExp(`[${String.fromCharCode(0x202f, 0x2009, 0x2007)}]`, "g");
export const NBSP = String.fromCharCode(0xa0);

/** Letters and signs outside the fonts that have a close equivalent inside them. */
const EQUIVALENTS: Record<string, string> = Object.fromEntries(
  [
    [0x2212, "-"], // minus sign
    [0x2010, "-"],
    [0x2011, "-"],
    [0x0141, "L"],
    [0x0142, "l"],
    [0x0110, "D"],
    [0x0111, "d"],
    [0x0131, "i"],
    [0x0127, "h"],
  ].map(([code, value]) => [String.fromCharCode(code as number), value as string]),
);

function isPrintable(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return char === "\n" || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(char);
}

/**
 * A text the standard fonts can draw. Thin and narrow spaces (French
 * thousands) become non-breaking spaces; a letter outside the font keeps its
 * base letter when it has one ("ā" → "a"), else becomes "?".
 */
export function printable(text: string): string {
  return [...text.normalize("NFC").replace(NARROW_SPACES, NBSP).replace(/\r\n?/g, "\n")]
    .map((char) => {
      if (isPrintable(char)) return char;
      if (EQUIVALENTS[char]) return EQUIVALENTS[char];
      const base = char.normalize("NFKD").replace(/\p{M}/gu, "");
      return base && [...base].every(isPrintable) ? base : "?";
    })
    .join("");
}

/** Renders a document to a PDF file, A4, on as many pages as it needs. Same content, same bytes. */
export function renderDocument(content: DocumentContent, stamp: DocumentStamp): Promise<Buffer> {
  const { reference, version } = stamp;
  // A report (lot 22) has no version: it is made again from the data, never reissued.
  const stamped = version === undefined ? reference : `${reference} · ${content.labels.version} ${version}`;
  const issuedAt = new Date(content.issuedAtIso);
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: MARGIN + HEADER, bottom: MARGIN + FOOTER, left: MARGIN, right: MARGIN },
    bufferPages: true,
    autoFirstPage: false,
    info: { Title: printable(`${content.title} ${reference}`), Author: printable(content.brand), Creator: printable(content.brand), CreationDate: issuedAt, ModDate: issuedAt },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = MARGIN;
  const width = () => doc.page.width - 2 * MARGIN;
  const bottom = () => doc.page.height - MARGIN - FOOTER;

  /** The style of a text that flows onto the next page: set again under the band of that page. */
  let flowing: { font: string; size: number; color: string } | null = null;

  doc.on("pageAdded", () => {
    // The brand band of every page: the name, a blue rule and an orange mark.
    doc.save();
    doc.font("Helvetica-Bold").fontSize(13).fillColor(NAVY).text(printable(content.brand), left, MARGIN, { width: width() * 0.6, lineBreak: false, ellipsis: true });
    doc.font("Helvetica").fontSize(9).fillColor(GREY).text(printable(reference), left, MARGIN + 3, { width: width(), align: "right", lineBreak: false });
    doc.rect(left, MARGIN + 22, width(), 2).fill(BLUE);
    doc.rect(left, MARGIN + 22, 40, 2).fill(ORANGE);
    doc.restore();
    if (flowing) doc.font(flowing.font).fontSize(flowing.size).fillColor(flowing.color);
    doc.x = left;
    doc.y = MARGIN + HEADER;
  });
  doc.addPage();

  /** Starts a new page when `height` does not fit on this one. */
  const room = (height: number) => {
    if (doc.y + height > bottom()) doc.addPage();
  };
  const heading = (text: string) => {
    room(40);
    doc.moveDown(0.8);
    doc.font("Helvetica-Bold").fontSize(11).fillColor(NAVY).text(printable(text), left, doc.y, { width: width() });
    doc.moveDown(0.3);
  };

  // Title and the lines that identify the operation.
  doc.font("Helvetica-Bold").fontSize(20).fillColor(NAVY).text(printable(content.title), left, doc.y, { width: width() });
  doc.moveDown(0.4);
  const meta: [string, string][] = [...content.meta, [content.labels.reference, stamped]];
  for (const [label, value] of meta) {
    const y = doc.y;
    doc.font("Helvetica").fontSize(9.5).fillColor(GREY);
    const labelHeight = doc.heightOfString(printable(label), { width: 150 });
    doc.font("Helvetica-Bold").fontSize(9.5);
    const valueHeight = doc.heightOfString(printable(value), { width: width() - 160 });
    room(Math.max(labelHeight, valueHeight) + 2);
    const top = doc.y === y ? y : doc.y;
    // The band of a new page changes the font: it is set again for each line.
    doc.font("Helvetica").fontSize(9.5).fillColor(GREY).text(printable(label), left, top, { width: 150 });
    doc.font("Helvetica-Bold").fillColor(NAVY).text(printable(value), left + 160, top, { width: width() - 160 });
    doc.y = top + Math.max(labelHeight, valueHeight) + 2;
  }

  // The parties, side by side.
  if (content.parties.length > 0) {
    doc.moveDown(0.8);
    const gap = 16;
    const boxWidth = (width() - gap * (content.parties.length - 1)) / content.parties.length;
    const inner = boxWidth - 20;
    doc.fontSize(9.5);
    const heights = content.parties.map((party) => {
      doc.font("Helvetica-Bold");
      let height = doc.heightOfString(printable(party.title), { width: inner }) + 4;
      doc.font("Helvetica");
      for (const line of party.lines) height += doc.heightOfString(printable(line), { width: inner });
      return height + 20;
    });
    const boxHeight = Math.max(...heights);
    room(boxHeight);
    const top = doc.y;
    content.parties.forEach((party, index) => {
      const x = left + index * (boxWidth + gap);
      doc.save().rect(x, top, boxWidth, boxHeight).fill(SOFT).restore();
      doc.font("Helvetica-Bold").fontSize(9.5).fillColor(NAVY).text(printable(party.title), x + 10, top + 10, { width: inner });
      doc.moveDown(0.2);
      doc.font("Helvetica").fillColor(NAVY);
      for (const line of party.lines) doc.text(printable(line), x + 10, doc.y, { width: inner });
    });
    doc.x = left;
    doc.y = top + boxHeight;
  }

  for (const block of content.blocks) {
    heading(block.title);
    if (block.kind === "text") {
      flowing = { font: "Helvetica", size: 9.5, color: NAVY };
      doc.font(flowing.font).fontSize(flowing.size).fillColor(flowing.color);
      // Flowing text: a long text continues on the next page, under the band, in its own style.
      doc.text(printable(block.text), left, doc.y, { width: width() });
      flowing = null;
    } else if (block.kind === "rows") {
      for (const [label, value] of block.rows) {
        doc.fontSize(9.5).font("Helvetica");
        const height = Math.max(doc.heightOfString(printable(label), { width: 170 }), doc.font("Helvetica-Bold").heightOfString(printable(value), { width: width() - 180 })) + 4;
        room(height);
        const top = doc.y;
        doc.font("Helvetica").fontSize(9.5).fillColor(GREY).text(printable(label), left, top, { width: 170 });
        doc.font("Helvetica-Bold").fillColor(NAVY).text(printable(value), left + 180, top, { width: width() - 180 });
        doc.y = top + height;
      }
    } else {
      const total = block.columns.reduce((sum, column) => sum + column.width, 0);
      const widths = block.columns.map((column) => (column.width / total) * width());
      const cell = 5;
      const drawRow = (cells: string[], bold: boolean, fill?: string) => {
        doc.fontSize(9).font(bold ? "Helvetica-Bold" : "Helvetica");
        const height = Math.max(...cells.map((text, index) => doc.heightOfString(printable(text), { width: (widths[index] ?? 0) - 2 * cell }))) + 2 * cell;
        return { height, draw: (top: number) => {
          doc.fontSize(9).font(bold ? "Helvetica-Bold" : "Helvetica");
          if (fill) doc.save().rect(left, top, width(), height).fill(fill).restore();
          let x = left;
          cells.forEach((text, index) => {
            const columnWidth = widths[index] ?? 0;
            doc.fillColor(NAVY).text(printable(text), x + cell, top + cell, { width: columnWidth - 2 * cell, align: block.columns[index]?.align ?? "left" });
            x += columnWidth;
          });
          doc.save().moveTo(left, top + height).lineTo(left + width(), top + height).lineWidth(0.5).strokeColor("#C9D6E2").stroke().restore();
          doc.x = left;
          doc.y = top + height;
        } };
      };
      const header = drawRow(block.columns.map((column) => column.label), true, SOFT);
      const drawHeader = () => header.draw(doc.y);
      const totals = (block.totals ?? []).map(([label, value]) => {
        doc.fontSize(10).font("Helvetica-Bold");
        return { label, value, height: Math.max(doc.heightOfString(printable(label), { width: width() / 4 + 20 }), doc.heightOfString(printable(value), { width: width() / 4 })) + 8 };
      });
      const totalsHeight = totals.reduce((sum, total) => sum + total.height, 0);
      room(header.height * 2);
      drawHeader();
      block.rows.forEach((cells, index) => {
        const row = drawRow(cells, false);
        // A row never splits: it moves whole to the next page, under the column titles again.
        // The last row keeps the totals with it, so a total never stands alone on a page.
        const needed = row.height + (index === block.rows.length - 1 ? totalsHeight : 0);
        if (doc.y + needed > bottom()) {
          doc.addPage();
          drawHeader();
        }
        row.draw(doc.y);
      });
      for (const { label, value, height } of totals) {
        room(height);
        doc.fontSize(10).font("Helvetica-Bold");
        const top = doc.y + 4;
        doc.fillColor(NAVY).text(printable(label), left + width() / 2, top, { width: width() / 4 + 20 });
        doc.text(printable(value), left + (width() * 3) / 4, top, { width: width() / 4, align: "right" });
        doc.x = left;
        doc.y = top + height;
      }
    }
  }

  // The notice, apart.
  doc.moveDown(1);
  doc.font("Helvetica-Oblique").fontSize(9);
  room(doc.heightOfString(printable(content.notice), { width: width() }) + 10);
  doc.font("Helvetica-Oblique").fontSize(9).fillColor(GREY).text(printable(content.notice), left, doc.y, { width: width() });

  // The foot of every page: reference, version and page number.
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const margins = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const line = `${stamped} · ${content.labels.page} ${index - range.start + 1} ${content.labels.of} ${range.count}`;
    doc.font("Helvetica").fontSize(8).fillColor(GREY).text(printable(line), left, doc.page.height - MARGIN - 12, { width: width(), align: "center", lineBreak: false });
    doc.page.margins.bottom = margins;
  }
  doc.end();
  return done;
}
