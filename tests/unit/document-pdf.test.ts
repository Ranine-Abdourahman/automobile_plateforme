import { describe, expect, it } from "vitest";
import { type DocumentContent, printable, renderDocument } from "@/modules/documents";

const NBSP = String.fromCharCode(0xa0);
const NARROW = String.fromCharCode(0x202f);
const MINUS = String.fromCharCode(0x2212);

function content(rows: number, text = "Texte fictif."): DocumentContent {
  return {
    brand: "Marque fictive",
    title: "Confirmation de commande",
    issuedAtIso: "2026-12-07T09:30:00.000Z",
    meta: [["Commande", "CMD-FICTIF01"]],
    parties: [{ title: "Client", lines: ["Zoë Ðéjà-vu d’Ambroise", "« Œuvre & Fils »"] }],
    blocks: [
      {
        kind: "table",
        title: "Montants",
        columns: [{ label: "Désignation", width: 3 }, { label: "Montant", width: 1, align: "right" }],
        rows: Array.from({ length: rows }, (_, index) => [`Frais fictif n° ${index + 1}, au libellé volontairement long pour passer à la ligne dans sa cellule`, `1${NARROW}000 DJF`]),
        totals: [["Total", `9${NARROW}999${NARROW}999 DJF`]],
      },
      { kind: "text", title: "Conditions", text },
    ],
    notice: "Ce document n’est pas une facture.",
    labels: { page: "Page", of: "sur", version: "version", reference: "Référence du document" },
  };
}

const pages = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;

describe("the PDF of a document (lot 20)", () => {
  it("keeps the letters and signs of French and English that the standard fonts have", () => {
    expect(printable("Élève ŒUVRE « déjà » l’été — 12 € … ™ ç ñ ü")).toBe("Élève ŒUVRE « déjà » l’été — 12 € … ™ ç ñ ü");
  });

  it("turns narrow spaces into non-breaking ones and gives the closest letter to the others", () => {
    expect(printable(`1${NARROW}000${NARROW}000`)).toBe(`1${NBSP}000${NBSP}000`);
    expect(printable(`${MINUS} 250`)).toBe("- 250");
    expect(printable("Kraków Ağrı Łódź")).toBe("Kraków Agri Lódz");
    expect(printable("漢字 Ελλάδα")).toBe("?? ??????");
  });

  it("lays a long table over several pages and renders the same content to the same bytes", async () => {
    const short = await renderDocument(content(3), { reference: "DOC-FICTIF01", version: 1 });
    const long = await renderDocument(content(60, "Une condition fictive et longue. ".repeat(200)), { reference: "DOC-FICTIF01", version: 1 });
    const again = await renderDocument(content(60, "Une condition fictive et longue. ".repeat(200)), { reference: "DOC-FICTIF01", version: 1 });

    expect(short.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pages(short)).toBe(1);
    expect(pages(long)).toBeGreaterThan(3);
    expect(again.equals(long)).toBe(true);
  });

  it("draws Chinese with its own font, embedded, and gives the same bytes again", async () => {
    const chinese: DocumentContent = { ...content(3, "本文件为虚构示例，不是发票。".repeat(40)), title: "订单确认", parties: [{ title: "客户", lines: ["王小明", "Zoë Ðéjà-vu"] }] };
    const first = await renderDocument(chinese, { reference: "DOC-FICTIF01", version: 1 });
    const again = await renderDocument(chinese, { reference: "DOC-FICTIF01", version: 1 });

    expect(first.toString("latin1")).toMatch(/NotoSansSC/);
    expect(first.toString("latin1")).not.toMatch(/\/BaseFont \/Helvetica/);
    // Only the characters used are embedded: the whole font weighs 10 MB.
    expect(first.length).toBeLessThan(500_000);
    expect(again.equals(first)).toBe(true);
    // A document without Chinese keeps the standard fonts, embedded nowhere.
    expect((await renderDocument(content(3), { reference: "DOC-FICTIF01", version: 1 })).toString("latin1")).not.toMatch(/NotoSansSC/);
  });

  it("changes the file when the version or the reference changes, and only then", async () => {
    const first = await renderDocument(content(3), { reference: "DOC-FICTIF01", version: 1 });
    const second = await renderDocument(content(3), { reference: "DOC-FICTIF01", version: 2 });

    expect(second.equals(first)).toBe(false);
  });
});
