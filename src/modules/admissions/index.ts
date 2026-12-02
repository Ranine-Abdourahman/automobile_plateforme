/**
 * Admissions: how a company asks to become a seller (lot 06), how the
 * administrators review the request (lot 06), accept it and invite it (lot 07),
 * and how the invited company proves its address with a code (lot 08). The
 * registration form and the final validation arrive with lot 09. The only
 * entry point of the module.
 */
export { getAdmissionCounts, listRecentApplications, normalizePhone, submitSellerApplication } from "./seller-applications";
export type { ApplicationSummary, SellerApplicationInput } from "./seller-applications";
export {
  NOTE_CHANNELS,
  addApplicationNote,
  availableReviewActions,
  countApplicationsByStatus,
  getApplicationReview,
  invitationActions,
  listApplications,
  reviewApplication,
} from "./review";
export type { ApplicationFilters, ApplicationListItem, EmailState } from "./review";
export {
  INVALID_LINK_MESSAGE,
  acceptApplication,
  getOnboardingRegistration,
  inspectInvitation,
  requestInvitationCode,
  resendInvitation,
  revokeInvitation,
  verifyInvitationCode,
} from "./invitations";
export {
  ONBOARDING_SETTING_BOUNDS,
  ONBOARDING_SETTING_KEYS,
  SETTINGS_MISSING_MESSAGE,
  readOnboardingSettings,
  setOnboardingSettings,
} from "./onboarding-settings";
export type { OnboardingSettings } from "./onboarding-settings";
export {
  APPLICATION_EVENTS,
  APPLICATION_RECEIVED_MESSAGE,
  INVITATION_EVENTS,
  NOTIFICATION_APPLICATION_RECEIVED,
  admissionEventHandlers,
  applicantMessage,
  onboardingMessage,
} from "./events";
export type { ApplicantLocale } from "./events";
