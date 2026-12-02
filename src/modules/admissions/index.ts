/**
 * Admissions: how a company asks to become a seller. Only the public request
 * exists for now; review, invitation and registration arrive with lots 06 to 09.
 * The only entry point of the module.
 */
export { getAdmissionCounts, listRecentApplications, normalizePhone, submitSellerApplication } from "./seller-applications";
export type { ApplicationSummary, SellerApplicationInput } from "./seller-applications";
