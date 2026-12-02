import { getEnv } from "@/core/config/env";

/**
 * Paths never offered to search engines, whatever the switch says: the
 * private spaces, the sign-in and account recovery pages, the seller
 * onboarding (its links carry a token) and the file route.
 */
export const NOT_INDEXED_PREFIXES = [
  "/admin",
  "/vendeur",
  "/compte",
  "/securite",
  "/connexion",
  "/mot-de-passe-oublie",
  "/reinitialisation",
  "/inscription-vendeur",
  "/composants",
  "/api",
] as const;

export function isNotIndexedPath(pathname: string): boolean {
  return NOT_INDEXED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** True when the operator opened indexing (SEARCH_INDEXING=open). Closed by default. */
export function isIndexingOpen(): boolean {
  return getEnv().SEARCH_INDEXING === "open";
}

/** The public address of the site, for absolute links in metadata, the sitemap and robots.txt. */
export function siteUrl(): URL | undefined {
  const value = getEnv().APP_URL;
  return value ? new URL(value) : undefined;
}
