/**
 * Drafts of a long form, kept on this device until the form is sent (UI-06).
 *
 * What is kept: the values typed, never the sensitive ones (passwords, payout
 * details, files), which the form names. A draft expires after a week, and is
 * removed once the form has been sent. A draft that the server must keep for
 * its owner, on any device (the seller file, lot 09), is stored by its module.
 */

export type DraftValues = Record<string, string>;

type StoredDraft = { version: 1; savedAt: string; values: DraftValues };

export const DRAFT_MAX_AGE_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

export function draftKey(formId: string): string {
  return `brouillon:${formId}`;
}

/** The draft to store, without the sensitive fields and without empty values. */
export function serializeDraft(values: DraftValues, sensitive: readonly string[], now: Date): string {
  const kept = Object.fromEntries(Object.entries(values).filter(([name, value]) => !sensitive.includes(name) && value.trim() !== ""));
  const draft: StoredDraft = { version: 1, savedAt: now.toISOString(), values: kept };
  return JSON.stringify(draft);
}

/**
 * The values of a stored draft, or null when there is none, when it is too old
 * or unreadable. A sensitive field found in an old draft is dropped.
 */
export function readDraft(
  raw: string | null,
  sensitive: readonly string[],
  now: Date,
): { values: DraftValues; savedAt: Date } | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const draft = parsed as Partial<StoredDraft>;
  if (draft.version !== 1 || typeof draft.savedAt !== "string" || !draft.values || typeof draft.values !== "object") return null;
  const savedAt = new Date(draft.savedAt);
  if (Number.isNaN(savedAt.getTime()) || now.getTime() - savedAt.getTime() > DRAFT_MAX_AGE_DAYS * DAY) return null;

  const values = Object.fromEntries(
    Object.entries(draft.values).filter(([name, value]) => !sensitive.includes(name) && typeof value === "string"),
  ) as DraftValues;
  return Object.keys(values).length > 0 ? { values, savedAt } : null;
}

/** Browser storage may be missing or refused (private window, quota): a draft is then simply not kept. */
export function safeStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export type StepField = {
  name: string;
  required?: boolean;
};

/** Required fields of a step left empty, keyed by field, with the message to show next to each. */
export function missingRequired(fields: readonly StepField[], values: DraftValues, message: string): Record<string, string[]> {
  return Object.fromEntries(
    fields.filter((field) => field.required && !(values[field.name] ?? "").trim()).map((field) => [field.name, [message]]),
  );
}

/** The first step holding one of the fields in error: where the form goes back after a server refusal. */
export function firstStepWithError(steps: readonly { fields: readonly StepField[] }[], fieldErrors: Record<string, string[]>): number {
  const index = steps.findIndex((step) => step.fields.some((field) => (fieldErrors[field.name] ?? []).length > 0));
  return index === -1 ? steps.length - 1 : index;
}
