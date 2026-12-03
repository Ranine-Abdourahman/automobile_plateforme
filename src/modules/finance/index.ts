/**
 * Finance: the commission of each sale and the sellers' accounts (lot 16,
 * decision BD-01). Payouts come with lot 17. The only entry point of the module.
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
  recordLedgerAdjustment,
} from "./ledger";
