import { getEnv } from "@/core/config/env";
import type { OutboxHandlers } from "@/core/events/outbox";
import { createMailTransport } from "@/core/mail/mail-transport";
import { admissionEventHandlers } from "@/modules/admissions";
import { afterSalesEventHandlers } from "@/modules/aftersales";
import { catalogEventHandlers } from "@/modules/catalog";
import { customerEventHandlers } from "@/modules/customers";
import { withDocuments } from "@/modules/documents";
import { payoutEventHandlers } from "@/modules/finance";
import { deliveryEventHandlers, paymentEventHandlers, salesEventHandlers } from "@/modules/sales";

/**
 * Every business event type and the handler that reacts to it after commit.
 * Each module exports its handlers through its entry point and they are listed
 * here, with the services they need. An event that issues a document (lot 20)
 * issues it before its e-mail leaves.
 */
export function buildEventHandlers(): OutboxHandlers {
  const env = getEnv();
  const mail = createMailTransport(env);
  return withDocuments({
    ...admissionEventHandlers({ mail, encryptionKey: env.AUTH_ENCRYPTION_KEY, baseUrl: env.APP_URL }),
    ...catalogEventHandlers({ mail }),
    ...customerEventHandlers({ mail, baseUrl: env.APP_URL }),
    ...salesEventHandlers({ mail, baseUrl: env.APP_URL }),
    ...paymentEventHandlers({ mail, baseUrl: env.APP_URL }),
    ...payoutEventHandlers({ mail, baseUrl: env.APP_URL }),
    ...deliveryEventHandlers({ mail, baseUrl: env.APP_URL }),
    ...afterSalesEventHandlers({ mail, baseUrl: env.APP_URL }),
  });
}
