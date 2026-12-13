import type { Period } from "@/modules/reports";

/** The wording of the audit export (lot 23), in each language: it carries its own English version. */
export const AUDIT_WORDS = {
  fr: {
    title: "Journal d’audit",
    period: "Période",
    periodText: (period: Period) => `du ${period.firstDay} au ${period.lastDay} inclus (heure de Djibouti)`,
    filters: "Filtres",
    none: "aucun",
    generatedAt: "Généré le",
    rights: "Droits",
    rightsText: "Réservé à l’équipe de la plateforme (administrateurs ayant passé la double authentification).",
    secrets: "Les valeurs secrètes ne figurent jamais dans le journal ; une clé de ce type est remplacée par « [masqué] ».",
    truncated: (limit: number) => `Export limité aux ${limit} lignes les plus récentes : réduisez la période pour le reste.`,
    filterNames: { action: "Action", entityType: "Objet", entityId: "Identifiant", actor: "Auteur" },
    columns: ["Date", "Auteur", "Rôle", "Action", "Objet", "Identifiant", "Motif", "Détails"],
    platform: "Plateforme (tâche ou commande serveur)",
  },
  en: {
    title: "Audit log",
    period: "Period",
    periodText: (period: Period) => `from ${period.firstDay} to ${period.lastDay} inclusive (Djibouti time)`,
    filters: "Filters",
    none: "none",
    generatedAt: "Generated on",
    rights: "Access",
    rightsText: "Platform team only (administrators who passed the two-step verification).",
    secrets: "Secret values are never in the log; such a key is replaced with “[masqué]”.",
    truncated: (limit: number) => `Export limited to the ${limit} most recent lines: narrow the period for the rest.`,
    filterNames: { action: "Action", entityType: "Object", entityId: "Identifier", actor: "Author" },
    columns: ["Date", "Author", "Role", "Action", "Object", "Identifier", "Reason", "Details"],
    platform: "Platform (task or server command)",
  },
} as const;
