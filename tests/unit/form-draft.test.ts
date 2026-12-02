import { describe, expect, it } from "vitest";
import { DRAFT_MAX_AGE_DAYS, draftKey, firstStepWithError, missingRequired, readDraft, serializeDraft } from "@/app/_ui/form-draft";

const NOW = new Date("2026-12-02T08:00:00Z");
const SENSITIVE = ["password", "payoutDetails"];
const daysLater = (days: number) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);

describe("form drafts", () => {
  it("are taken back as they were typed", () => {
    const raw = serializeDraft({ companyName: "Auto Test SARL", city: "Djibouti" }, SENSITIVE, NOW);

    expect(readDraft(raw, SENSITIVE, daysLater(1))).toEqual({
      values: { companyName: "Auto Test SARL", city: "Djibouti" },
      savedAt: NOW,
    });
  });

  it("never keep a sensitive field", () => {
    const raw = serializeDraft({ companyName: "Auto Test SARL", password: "secret-123456", payoutDetails: "IBAN" }, SENSITIVE, NOW);

    expect(raw).not.toContain("secret-123456");
    expect(raw).not.toContain("IBAN");
  });

  it("drop a sensitive field found in a draft written before it was declared sensitive", () => {
    const raw = serializeDraft({ companyName: "A", password: "secret-123456" }, [], NOW);

    expect(readDraft(raw, SENSITIVE, NOW)?.values).toEqual({ companyName: "A" });
  });

  it("expire after a week", () => {
    const raw = serializeDraft({ companyName: "A" }, SENSITIVE, NOW);

    expect(readDraft(raw, SENSITIVE, daysLater(DRAFT_MAX_AGE_DAYS - 0.01))).not.toBeNull();
    expect(readDraft(raw, SENSITIVE, daysLater(DRAFT_MAX_AGE_DAYS + 0.01))).toBeNull();
  });

  it("are ignored when empty, unreadable or of another shape", () => {
    expect(readDraft(null, SENSITIVE, NOW)).toBeNull();
    expect(readDraft("{pas du json", SENSITIVE, NOW)).toBeNull();
    expect(readDraft(JSON.stringify({ version: 2, savedAt: NOW.toISOString(), values: { a: "b" } }), SENSITIVE, NOW)).toBeNull();
    expect(readDraft(serializeDraft({ companyName: "   " }, SENSITIVE, NOW), SENSITIVE, NOW)).toBeNull();
  });

  it("are stored under a key of their own form", () => {
    expect(draftKey("dossier-vendeur")).not.toBe(draftKey("annonce"));
  });
});

describe("steps of a form", () => {
  const steps = [
    { fields: [{ name: "companyName", required: true }, { name: "tradeName" }] },
    { fields: [{ name: "city", required: true }] },
    { fields: [{ name: "description", required: true }] },
  ];

  it("name each required field left empty, with its message", () => {
    expect(missingRequired(steps[0]!.fields, { companyName: "  ", tradeName: "" }, "Ce champ est obligatoire.")).toEqual({
      companyName: ["Ce champ est obligatoire."],
    });
    expect(missingRequired(steps[0]!.fields, { companyName: "Auto" }, "x")).toEqual({});
  });

  it("go back to the step of the first field the server refused", () => {
    expect(firstStepWithError(steps, { city: ["Ville inconnue."] })).toBe(1);
    expect(firstStepWithError(steps, { _form: ["Refusé."] })).toBe(2);
  });
});
