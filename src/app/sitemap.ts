import type { MetadataRoute } from "next";
import { listPublicReferences } from "@/modules/catalog";
import { isIndexingOpen, siteUrl } from "./_seo/indexing";

// Read at each request: the listings change, and so may the switch.
export const dynamic = "force-dynamic";

const PUBLIC_PAGES = ["/", "/vehicules", "/fonctionnement", "/devenir-vendeur", "/contact"];

/**
 * The public pages and every public listing, only when indexing is open and
 * the address of the site is known. Otherwise the sitemap is empty.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  if (!isIndexingOpen() || !base) return [];
  const listings = await listPublicReferences();
  return [
    ...PUBLIC_PAGES.map((path) => ({ url: new URL(path, base).toString() })),
    ...listings.map((listing) => ({ url: new URL(`/vehicules/${listing.reference}`, base).toString(), lastModified: listing.updatedAt })),
  ];
}
