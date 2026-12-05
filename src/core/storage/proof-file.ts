/**
 * The proofs the team and the customers attach (payment, payout, delivery):
 * a PDF, a JPEG or a PNG of at most 10 MB, recognised by its first bytes and
 * never by its name or the type the browser announces.
 */
export const PROOF_MAX_BYTES = 10 * 1024 * 1024;

export type ProofFormat = { contentType: string; extension: string };

const SIGNATURES: (ProofFormat & { matches: (data: Buffer) => boolean })[] = [
  { contentType: "image/jpeg", extension: "jpg", matches: (d) => d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff },
  { contentType: "image/png", extension: "png", matches: (d) => d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { contentType: "application/pdf", extension: "pdf", matches: (d) => d.subarray(0, 5).toString("latin1") === "%PDF-" },
];

/** The format of a proof, or the French message that refuses it (shown near the field). */
export function checkProofFile(data: Buffer): { format: ProofFormat } | { error: string } {
  if (data.length > PROOF_MAX_BYTES) return { error: "Le fichier dépasse 10 Mo." };
  const found = SIGNATURES.find((signature) => signature.matches(data));
  return found ? { format: { contentType: found.contentType, extension: found.extension } } : { error: "Formats acceptés : PDF, JPEG ou PNG." };
}

/** The original name kept for display: no path, no control character, at most 120 characters. */
export function cleanOriginalName(name: string): string | null {
  return name.replace(/[\/\u0000-\u001f]/g, "").slice(-120) || null;
}
