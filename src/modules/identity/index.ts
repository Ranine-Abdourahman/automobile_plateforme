/**
 * Identity: accounts, sessions, sign-in, access recovery, second factor and
 * the permission matrix. The only entry point of the module.
 */
export { ANONYMOUS } from "./principal";
export type { AccountPrincipal, AdminPrincipal, Principal, SellerPrincipal } from "./principal";
export { assertActiveSeller, assertAdministrator, assertCan, can, sellerAccessFor } from "./policies";
export type { SellerAccess } from "./policies";
export {
  createOnboardingSession,
  endOnboardingSession,
  resolveOnboardingSession,
  resolvePrincipal,
  revokeOtherSessions,
  signOut,
} from "./sessions";
export type { IssuedSession } from "./sessions";
export { signIn } from "./sign-in";
export type { SignInInput, SignInResult } from "./sign-in";
export { changePassword, requestPasswordReset, resetPassword } from "./passwords";
export type { RecoveryDependencies } from "./passwords";
export { beginSecondFactorEnrollment, confirmSecondFactorEnrollment, verifySecondFactor } from "./second-factor";
export type { SecondFactorDependencies } from "./second-factor";
export { ACCOUNT_LOCALES, isAccountLocale, rememberAccountLocale } from "./locale";
export type { AccountLocale } from "./locale";
export { createAdministrator, resetAdministratorPassword, resetAdministratorSecondFactor } from "./administrators";
export { createSellerAccount } from "./seller-accounts";
export { createCustomerAccount } from "./customer-accounts";
export type { NewAdministrator, SecondFactorReset } from "./administrators";
export { authorizeFileRead } from "./file-access";
export type { ReadableFile } from "./file-access";
