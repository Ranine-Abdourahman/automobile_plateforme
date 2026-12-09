"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { SIGN_IN_PATH, getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { NOTIFICATIONS_PATH, describeNotification } from "@/app/_ui/notification-text";
import { NotFoundError } from "@/core/errors/app-error";
import { type NotificationReader, markAllNotificationsRead, markNotificationRead, readerOf } from "@/modules/notifications";

/** The reader, or the sign-in page for a visitor whose session ended. */
async function currentReader(): Promise<{ reader: NotificationReader; principal: Awaited<ReturnType<typeof getPrincipal>> }> {
  const principal = await getPrincipal();
  let reader: NotificationReader;
  try {
    reader = readerOf(principal);
  } catch {
    redirect(SIGN_IN_PATH);
  }
  return { reader, principal };
}

/**
 * Opens a notification: it becomes read for its reader only, then the page
 * it is about opens. The page is worked out on the server from the stored
 * notification, never taken from the form.
 */
export async function openNotificationAction(notificationId: string): Promise<void> {
  const { reader, principal } = await currentReader();
  const { t } = await getI18n();
  let target = NOTIFICATIONS_PATH[reader.space];
  try {
    const notification = await markNotificationRead(principal, notificationId);
    target = describeNotification(reader.space, notification, t).href ?? target;
  } catch (error) {
    // Someone else's, or none: back to the reader's own list.
    if (!(error instanceof NotFoundError)) throw error;
  }
  revalidatePath(NOTIFICATIONS_PATH[reader.space]);
  redirect(target);
}

/** Marks one notification as read without leaving the list. */
export async function markNotificationReadAction(notificationId: string): Promise<void> {
  const { reader, principal } = await currentReader();
  try {
    await markNotificationRead(principal, notificationId);
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
  }
  revalidatePath(NOTIFICATIONS_PATH[reader.space]);
}

/** Marks every notification of the reader as read, on the reader's explicit request. */
export async function markAllNotificationsReadAction(): Promise<void> {
  const { reader, principal } = await currentReader();
  await markAllNotificationsRead(principal);
  revalidatePath(NOTIFICATIONS_PATH[reader.space]);
}
