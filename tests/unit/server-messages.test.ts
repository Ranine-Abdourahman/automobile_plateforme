import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TooManyRequestsError, ValidationError } from "@/core/errors/app-error";
import { toFormError } from "@/app/_auth/form-state";
import { hasEnglishVersion, translateFieldErrors, translateServerMessage } from "@/app/_i18n/server-messages";

/** Folders whose French sentences can reach a page. `src/core/config` speaks to the operator, not to the user. */
const SOURCES = ["src/core/errors", "src/core/db", "src/core/money", "src/core/storage", "src/core/validation", "src/modules", "src/app/_auth"];

/**
 * Sentences that are not shown on a page as server messages: lines of e-mails,
 * which carry their own English version. (E-mail bodies written with `\n` are
 * skipped by the reader below.) The sentence of VEN-04 is shown on the page
 * from the dictionaries.
 */
const NOT_SHOWN = new Set([
  "Une réinitialisation du mot de passe a été demandée pour votre compte.",
  "Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.",
  "Votre demande a bien été reçue. Notre équipe vous contactera afin d’étudier votre candidature.",
  "Votre compte vendeur ne sera actif qu’après la validation de votre dossier complet par notre équipe.",
  // The exact sentence of the specification for a submitted file (VEN-13): shown from the dictionaries.
  "Votre inscription est terminée. Votre compte est en attente de validation par notre équipe. Vous recevrez un e-mail dès son activation.",
  // The notice printed on every document (lot 20): the documents carry their own English version.
  "Ce document n’est pas une facture. Il récapitule une opération enregistrée sur la plateforme, telle qu’elle était à sa date d’émission.",
  // Answers of `pnpm admin:reset-2fa` (lot 25), a server command: no page calls it.
  "Le motif est obligatoire (5 caractères au moins).",
  "Aucun administrateur avec cette adresse e-mail.",
]);

/** Files read by an operator on the server only, never on a page: the check before opening (lot 25). */
const OPERATOR_ONLY = new Set([path.join("src", "modules", "operations", "launch-readiness.ts")]);

/** Files that hold their own English version of every sentence: the wording of the reports (lot 22) and of the audit export (lot 23). */
const OWN_ENGLISH = new Set([path.join("src", "modules", "reports", "words.ts"), path.join("src", "modules", "operations", "audit-words.ts")]);

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : full.endsWith(".ts") ? [full] : [];
  });
}

/**
 * French sentences written in the sources: a quoted string that starts with a
 * capital letter and ends with a full stop. Template literals are read with
 * each `${…}` replaced by a sample value, so their pattern is checked too.
 */
function frenchSentences(): { file: string; sentence: string }[] {
  const found: { file: string; sentence: string }[] = [];
  for (const file of SOURCES.flatMap(filesUnder).filter((name) => !OWN_ENGLISH.has(name) && !OPERATOR_ONLY.has(name))) {
    const code = readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
      .join("\n");
    for (const match of code.matchAll(/"([^"\n]+)"|`([^`\n]+)`/g)) {
      const raw = match[1] ?? match[2] ?? "";
      if (raw.includes("\\n")) continue;
      const sample = raw.replace(/\$\{currency\.code\}/g, "DJF").replace(/\$\{[^}]*\}/g, "2").replace(/minute2/, "minutes");
      const isSentence = /^[A-ZÀ-Ý].* .*\.$/.test(sample);
      // English sentences (programming errors, the English e-mail) are not concerned.
      const isFrench = /[à-ÿ’]|\b(le|la|les|des|du|un|une|est|pas|votre|ce|cette|au|ou)\b/i.test(sample);
      if (isSentence && isFrench) found.push({ file, sentence: sample });
    }
  }
  return found;
}

describe("server messages in English", () => {
  it("finds the French sentences of the sources", () => {
    expect(frenchSentences().length).toBeGreaterThan(30);
  });

  it("have an English version for every French sentence that can reach a page", () => {
    const missing = frenchSentences()
      .filter(({ sentence }) => !NOT_SHOWN.has(sentence) && !hasEnglishVersion(sentence))
      .map(({ file, sentence }) => `${file}: ${sentence}`);

    expect(missing).toEqual([]);
  });

  it("leave French untouched", () => {
    expect(translateServerMessage("Élément introuvable.", "fr")).toBe("Élément introuvable.");
  });

  it("translate messages that carry a number or a currency", () => {
    expect(translateServerMessage("Trop de tentatives. Veuillez réessayer dans 1 minute.", "en")).toBe(
      "Too many attempts. Please try again in 1 minute.",
    );
    expect(translateServerMessage("Trop de tentatives. Veuillez réessayer dans 15 minutes.", "en")).toBe(
      "Too many attempts. Please try again in 15 minutes.",
    );
    expect(translateServerMessage("Un montant en USD comporte au plus 2 décimales.", "en")).toBe(
      "An amount in USD has at most 2 decimals.",
    );
  });

  it("show an unknown message as it was written, rather than nothing", () => {
    expect(translateServerMessage("Message inconnu.", "en")).toBe("Message inconnu.");
  });

  it("translate field errors one by one", () => {
    expect(translateFieldErrors({ email: ["Adresse e-mail invalide."] }, "en")).toEqual({ email: ["Invalid e-mail address."] });
  });

  it("reach the form in the language of the page", () => {
    const english = toFormError(new ValidationError(undefined, { code: ["Le code est obligatoire."] }), "en");
    const french = toFormError(new TooManyRequestsError(120), "fr");

    expect(english).toEqual({
      status: "error",
      message: "Some information is not valid.",
      fieldErrors: { code: ["The code is required."] },
    });
    expect(french).toMatchObject({ message: "Trop de tentatives. Veuillez réessayer dans 2 minutes." });
  });

  it("hide an unexpected error behind a generic message in both languages", () => {
    const failure = toFormError(new Error("détail interne"), "en");

    expect(failure).toMatchObject({ message: "An unexpected error occurred. Please try again." });
  });
});
