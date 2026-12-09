"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "./icons";

/** Every open tab of the site hears what another tab learned of the counter. */
const CHANNEL = "notifications";
/** How often an open, visible tab asks for the counter. */
const POLL_MS = 30_000;

type Props = {
  /** The count read on the server with the page: shown at once, before any script runs. */
  initialCount: number;
  href: string;
  labels: { bell: string; unread: string };
};

/**
 * The bell of the top bar (lot 21). The count comes with the page, then
 * follows by itself: every 30 seconds while the tab is visible, and at once
 * when the tab comes back, the connection returns, or another tab of the same
 * browser reads a notification. Opening the bell leads to the list and marks
 * nothing as read.
 */
export function NotificationBell({ initialCount, href, labels }: Props) {
  const [count, setCount] = useState(initialCount);
  // A newer page (after reading a notification) brings the fresh count: it wins.
  const [pageCount, setPageCount] = useState(initialCount);
  if (initialCount !== pageCount) {
    setPageCount(initialCount);
    setCount(initialCount);
  }

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications/unread", { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) return;
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "count" in body && typeof body.count === "number") setCount(body.count);
    } catch {
      // Offline or the server restarting: the next tick, or the return of the connection, asks again.
    }
  }, []);

  // ...and the other tabs hear it.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ count: initialCount });
    channel.close();
  }, [initialCount]);

  useEffect(() => {
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
    if (channel) {
      channel.onmessage = (message: MessageEvent<unknown>) => {
        const data = message.data;
        if (typeof data === "object" && data !== null && "count" in data && typeof data.count === "number") setCount(data.count);
      };
    }
    const whenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(whenVisible, POLL_MS);
    document.addEventListener("visibilitychange", whenVisible);
    window.addEventListener("online", whenVisible);
    window.addEventListener("focus", whenVisible);
    return () => {
      channel?.close();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", whenVisible);
      window.removeEventListener("online", whenVisible);
      window.removeEventListener("focus", whenVisible);
    };
  }, [refresh]);

  const label = count > 0 ? labels.unread.replace("{count}", String(count)) : labels.bell;
  return (
    <Link href={href} aria-label={label} title={label} className="relative flex min-h-10 min-w-10 items-center justify-center rounded-lg px-2 font-semibold hover:bg-brand-navy-raised">
      <Icon name="bell" className="size-5" />
      {count > 0 && (
        <span aria-hidden="true" className="absolute right-0 top-0.5 min-w-5 rounded-full bg-brand-orange px-1 text-center text-[0.6875rem] font-bold leading-5 text-brand-navy">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
