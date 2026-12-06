/**
 * After-sales: claims, refunds and their e-mails (lot 19, decision BD-06 of
 * 6 December 2026). The cancellation of an order and the return of its unit
 * to sale belong to sales; the seller's share of a refund to finance. The
 * only entry point of the module.
 */
export {
  CLAIM_EVENTS,
  CLAIM_REASONS,
  NOTIFICATION_CLAIM_ANSWERED,
  NOTIFICATION_CLAIM_OPENED,
  addClaimMessage,
  askClaimReply,
  closeClaim,
  countOpenClaims,
  getClaimForAdmin,
  getOwnClaim,
  getSellerClaim,
  listClaims,
  listOwnClaims,
  listSellerClaims,
  openClaim,
  resolveClaim,
  startClaimReview,
} from "./claims";
export type { ClaimMessageInput, ClaimReason, OpenClaimInput } from "./claims";
export {
  NOTIFICATION_REFUND_AFTER_PAYOUT,
  REFUND_EVENTS,
  approveRefund,
  countRefundsInProgress,
  executeRefund,
  getRefund,
  listRefunds,
  recordRefundFailure,
  rejectRefund,
  requestRefund,
  reviewRefund,
} from "./refunds";
export type { RefundExecutionInput, RefundRequestInput } from "./refunds";
export { afterSalesEventHandlers, afterSalesMessage } from "./events";
