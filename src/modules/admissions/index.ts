/**
 * Admissions: how a company asks to become a seller, and how the
 * administrators review the request (lot 06). Invitation and registration
 * arrive with lots 07 to 09. The only entry point of the module.
 */
export { getAdmissionCounts, listRecentApplications, normalizePhone, submitSellerApplication } from "./seller-applications";
export type { ApplicationSummary, SellerApplicationInput } from "./seller-applications";
export {
  NOTE_CHANNELS,
  addApplicationNote,
  availableReviewActions,
  countApplicationsByStatus,
  getApplicationReview,
  listApplications,
  reviewApplication,
} from "./review";
export type { ApplicationFilters, ApplicationListItem, EmailState } from "./review";
export {
  APPLICATION_EVENTS,
  APPLICATION_RECEIVED_MESSAGE,
  NOTIFICATION_APPLICATION_RECEIVED,
  admissionEventHandlers,
  applicantMessage,
} from "./events";
export type { ApplicantLocale } from "./events";
