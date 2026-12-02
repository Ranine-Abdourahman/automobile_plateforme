import type { SellerApplicationStatus } from "@/generated/prisma/client";

/** A state that asks for action carries the orange tone; the text always says which state it is (UI-04). */
export function applicationTone(status: SellerApplicationStatus): "orange" | "blue" | "navy" | "neutral" {
  if (status === "RECEIVED" || status === "INFO_REQUESTED") return "orange";
  if (status === "IN_REVIEW") return "blue";
  if (status === "ACCEPTED") return "navy";
  return "neutral";
}
