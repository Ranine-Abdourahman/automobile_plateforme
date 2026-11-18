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
    {
      service: "mail",
      state: "not_configured",
      detail: "No e-mail provider chosen yet (CT-03): every send fails with an explicit error.",
    },
    env.STORAGE_DRIVER === "local"
      ? {
          service: "storage",
          state: "ok",
          detail: `Local private folder "${env.STORAGE_LOCAL_DIR}" (development and tests only).`,
        }
      : {
          service: "storage",
          state: "not_configured",
          detail: "No storage configured (CT-04): every upload fails with an explicit error.",
        },
  ];
}
