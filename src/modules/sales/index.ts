/**
 * Sales: the order created by the acceptance of a quote, the hold of its
 * vehicle and its end without payment (lot 14, BD-05), the cancellation by
 * the team, and the payments received by the platform (lot 15, BD-03). The
 * only entry point of the module.
 */
export {
  acceptQuote,
  cancelOrder,
  expireOrderHolds,
  getCustomerDashboard,
  getOrderForAdmin,
  getOwnOrder,
  listOrders,
  listOwnOrders,
  listSellerSales,
} from "./orders";
export type { OrderDetail } from "./orders";
export {
  confirmPayment,
  countPendingPayments,
  declarePayment,
  listActivePaymentMethods,
  listPayments,
  orderTotalMinor,
  rejectPayment,
  setPaymentMethod,
} from "./payments";
export {
  ORDER_HOLD_BOUNDS,
  ORDER_HOLD_SETTING_KEY,
  SALES_SETTINGS_MISSING_MESSAGE,
  readOrderHoldHours,
  setOrderHoldHours,
} from "./sales-settings";
export { NOTIFICATION_ORDER_CREATED, NOTIFICATION_ORDER_EXPIRED, ORDER_EVENTS, orderMessage, salesEventHandlers } from "./events";
export { NOTIFICATION_PAYMENT_DECLARED, PAYMENT_EVENTS, paymentEventHandlers, paymentMessage } from "./payment-events";
