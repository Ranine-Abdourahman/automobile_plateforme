/**
 * Finance: the commission of each sale and the sellers' accounts (lot 16,
 * decision BD-01), payouts (lot 17) and the seller's share of refunds (lot 19). The only entry point of the module.
 */
export { calculateCommission, divideRounded, parseRatePercent, rateLabel } from "./commission-math";
export type { CommissionCalculation, CommissionTerms, SaleAmounts } from "./commission-math";
export { COMMISSION_POLICY, COMMISSION_RATE_MISSING_MESSAGE, findRuleInForce, getCommissionRules, recordCommissionRate } from "./commission-rules";
export {
  freezeSaleCommission,
  getFinanceOverview,
  getOrderCommission,
  getSalesCommissions,
  getSellerAccount,
  getSellerSale,
  isSalePaidOut,
  recordLedgerAdjustment,
  recordRefundShare,
} from "./ledger";
export {
  PAYOUT_EVENTS,
  approvePayout,
  failPayout,
  getPayout,
  getPayoutsOverview,
  getSellerPayouts,
  getSellerStatements,
  holdPayout,
  lineState,
  preparePayout,
  recordPayoutExecution,
  resumePayout,
  startPayout,
  withdrawPayout,
} from "./payouts";
export type { LineState, SellerStatement } from "./payouts";
export { payoutEventHandlers, payoutMessage } from "./payout-events";
