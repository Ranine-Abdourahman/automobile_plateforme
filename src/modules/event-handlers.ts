import type { OutboxHandlers } from "@/core/events/outbox";

/**
 * Every business event type and the handler that reacts to it after commit.
 * Each module exports its handlers through its entry point and they are listed
 * here. No business event exists before lot 06, so the registry starts empty:
 * the worker then has nothing to deliver.
 */
export const eventHandlers: OutboxHandlers = {};
