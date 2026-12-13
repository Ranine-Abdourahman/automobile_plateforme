/**
 * Sales: the order created by the acceptance of a quote, the hold of its
 * vehicle and its end without payment (lot 14, BD-05), the cancellation by
 * the team, the payments received by the platform (lot 15, BD-03), and the
 * pickup, transport and delivery (lot 18, BD-04), the cancellation of a paid
 * order and the return of its unit to sale after a check (lot 19, BD-06). The only entry point of the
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
  listSellerSales,
  releaseVehicleAfterCheck,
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
  listPaymentMethods,
  savePaymentMethod,
  setPaymentMethod,
} from "./payments";
export {
  ORDER_HOLD_BOUNDS,
  ORDER_HOLD_SETTING_KEY,
  SALES_SETTINGS_MISSING_MESSAGE,
  readOrderHoldHours,
  setOrderHoldHours,
  updateOrderHoldHours,
} from "./sales-settings";
export { NOTIFICATION_ORDER_CREATED, NOTIFICATION_ORDER_EXPIRED, ORDER_EVENTS, orderMessage, salesEventHandlers } from "./events";
export { NOTIFICATION_PAYMENT_DECLARED, PAYMENT_EVENTS, paymentEventHandlers, paymentMessage } from "./payment-events";
export {
  DELIVERY_EVENTS,
  DELIVERY_STEPS,
  INCIDENT_TYPES,
  confirmDelivery,
  confirmUnitReady,
  getCustomerDelivery,
  getDeliveryForAdmin,
  getSellerDelivery,
  listDeliveries,
  openDelivery,
  planDelivery,
  recordDeliveryStep,
  reportDeliveryIncident,
} from "./deliveries";
export type { DeliveryStep, HandOverInput, IncidentInput, PlanInput, ReadyInput, StepInput } from "./deliveries";
export { deliveryEventHandlers, deliveryMessage } from "./delivery-events";
