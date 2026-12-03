/**
 * Sales (lot 14, decision BD-05): the order created by the acceptance of a
 * quote, the hold of its vehicle, the end of holds without payment and the
 * cancellation by the team. Payments are lot 15. The only entry point of the
 * module.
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
} from "./orders";
export type { OrderDetail } from "./orders";
export {
  ORDER_HOLD_BOUNDS,
  ORDER_HOLD_SETTING_KEY,
  SALES_SETTINGS_MISSING_MESSAGE,
  readOrderHoldHours,
  setOrderHoldHours,
} from "./sales-settings";
export { NOTIFICATION_ORDER_CREATED, NOTIFICATION_ORDER_EXPIRED, ORDER_EVENTS, orderMessage, salesEventHandlers } from "./events";
