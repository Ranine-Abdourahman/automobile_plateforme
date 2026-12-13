import { cache } from "react";
import { currentBrandName } from "@/core/settings/platform-identity";

/** The platform's name, read once per request (lot 23: a setting, the working title until BD-12). */
export const brandName = cache(currentBrandName);
