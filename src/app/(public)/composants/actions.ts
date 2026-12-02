"use server";

import { notFound } from "next/navigation";
import type { FormState } from "@/app/_auth/form-state";
import { getI18n } from "@/app/_i18n/locale";

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
};

/**
 * The demonstration of the step-by-step form. It saves nothing: it checks what
 * a real action would check again on the server, so that a refusal can be seen
 * sending the person back to the right step.
 */
export async function demoStepFormAction(_previous: FormState, formData: FormData): Promise<FormState> {
  if (process.env.NODE_ENV === "production") notFound();
  const { t } = await getI18n();

  const fieldErrors: Record<string, string[]> = {};
  for (const name of ["companyName", "country", "phone", "description"]) {
    if (!text(formData, name)) fieldErrors[name] = [t.form.required];
  }
  if (!fieldErrors.description && text(formData, "description").length < 20) fieldErrors.description = [t.demo.descriptionTooShort];

  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", message: t.form.checkStep, fieldErrors };
  }
  return { status: "done", message: t.demo.doneBody };
}
