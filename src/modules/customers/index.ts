/**
 * Customers (lot 13): the customer account and its profile, the requests about
 * a vehicle (information, quote, visit), the exchanges with the team and the
 * versions of a quote. Accepting a quote creates an order: that is the sales
 * module (lot 14). The only entry point of the module.
 */
export {
  assertCustomer,
  assertVerifiedCustomer,
  getCustomerAccount,
  requestCustomerEmailCode,
  signUpCustomer,
  updateCustomerProfile,
  verifyCustomerEmail,
} from "./accounts";
export type { CustomerProfileInput } from "./accounts";
export {
  addCustomerMessage,
  closeRequest,
  countOpenRequests,
  createCustomerRequest,
  getOwnRequest,
  getRequestForAdmin,
  listOwnRequests,
  listRequests,
  replyToRequest,
  requestQuoteChange,
  sendQuoteVersion,
} from "./requests";
export type { QuoteInput, RequestDetail, RequestFilters } from "./requests";
export { isQuoteExpired, quoteTotals } from "./quote-totals";
export type { QuoteAmounts, QuoteTotals } from "./quote-totals";
export {
  CUSTOMER_EVENTS,
  NOTIFICATION_CUSTOMER_MESSAGE,
  NOTIFICATION_QUOTE_CHANGE_REQUESTED,
  NOTIFICATION_REQUEST_RECEIVED,
  customerEventHandlers,
  customerMessage,
} from "./events";
