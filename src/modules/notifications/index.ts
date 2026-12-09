/**
 * Notifications (lot 21): the notification centre of every account, the
 * e-mails of the business events through the delivery log, and what the team
 * sees of the background work. The only entry point of the module.
 */
export { administratorIds, announce, notifyUsers } from "./announce";
export type { AnnouncedMail, Announcement, Recipient } from "./announce";
export { countUnreadNotifications, listNotifications, markAllNotificationsRead, markNotificationRead, readerOf } from "./center";
export type { NotificationItem, NotificationReader } from "./center";
export { getDeliveryOverview, listEmailDeliveries, listFailedEvents, retryFailedEvent } from "./operations";
export type { DeliveryOverview, EmailDeliveryItem, FailedEventItem } from "./operations";
