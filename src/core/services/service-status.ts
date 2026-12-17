import type { Env } from "@/core/config/env";

export type ServiceState = "ok" | "not_configured" | "unreachable";

export type ServiceStatus = {
  service: "database" | "mail" | "storage";
  state: ServiceState;
  detail: string;
};

/** States that can be read from configuration alone, without calling anything. */
export function describeConfiguredServices(
  env: Pick<Env, "MAIL_TRANSPORT" | "STORAGE_DRIVER" | "STORAGE_LOCAL_DIR">,
): ServiceStatus[] {
  return [
    env.MAIL_TRANSPORT === "smtp"
      ? {
          service: "mail",
          state: "ok",
          detail: "SMTP service configured; it is reached only when a message leaves (see the delivery log).",
        }
      : {
          service: "mail",
          state: "not_configured",
          detail: "No e-mail service configured (MAIL_TRANSPORT=disabled): every send fails with an explicit error.",
        },
    env.STORAGE_DRIVER === "local"
      ? {
          service: "storage",
          state: "ok",
          detail: `Local private folder "${env.STORAGE_LOCAL_DIR}" (development and tests only).`,
        }
      : env.STORAGE_DRIVER === "vercel-blob"
        ? {
            service: "storage",
            state: "ok",
            detail: "Private Vercel Blob store; it is reached only when a file is written or read.",
          }
        : {
          service: "storage",
          state: "not_configured",
          detail: "No storage configured (CT-04): every upload fails with an explicit error.",
        },
  ];
}
