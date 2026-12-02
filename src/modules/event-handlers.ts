import { getEnv } from "@/core/config/env";
import type { OutboxHandlers } from "@/core/events/outbox";
import { createMailTransport } from "@/core/mail/mail-transport";
import { admissionEventHandlers } from "@/modules/admissions";

/**
 * Every business event type and the handler that reacts to it after commit.
 * Each module exports its handlers through its entry point and they are listed
 * here, with the services they need.
 */
export function buildEventHandlers(): OutboxHandlers {
  const mail = createMailTransport(getEnv());
  return {
    ...admissionEventHandlers({ mail }),
  };
}
