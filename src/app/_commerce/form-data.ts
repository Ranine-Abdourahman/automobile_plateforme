/** Reading the fields of a submitted form in the actions of lot 19. */
export function textOf(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** An uploaded file, or null when none was chosen. */
export async function uploadOf(formData: FormData, name: string): Promise<{ originalName: string; data: Buffer } | null> {
  const file = formData.get(name);
  return file instanceof File && file.size > 0 ? { originalName: file.name, data: Buffer.from(await file.arrayBuffer()) } : null;
}
