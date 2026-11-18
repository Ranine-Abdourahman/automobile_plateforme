/**
 * Display name of the platform. The brand is not chosen yet (decision BD-12),
 * so it stays a parameter and falls back to a neutral working title.
 */
export const brand = {
  name: process.env.APP_NAME?.trim() || "Marketplace automobile",
} as const;
