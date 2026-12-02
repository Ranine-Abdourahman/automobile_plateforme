import type { MetadataRoute } from "next";
import { NOT_INDEXED_PREFIXES, isIndexingOpen, siteUrl } from "./_seo/indexing";

// Read at each request: the switch is an environment setting, not a build-time one.
export const dynamic = "force-dynamic";

/** Closed: nothing may be crawled. Open: the public pages, never the private spaces (lot 12). */
export default function robots(): MetadataRoute.Robots {
  if (!isIndexingOpen()) return { rules: { userAgent: "*", disallow: "/" } };
  const base = siteUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...NOT_INDEXED_PREFIXES] },
    sitemap: base ? new URL("/sitemap.xml", base).toString() : undefined,
  };
}
