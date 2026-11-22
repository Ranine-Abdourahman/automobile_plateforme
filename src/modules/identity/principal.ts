import type { SellerCompanyStatus } from "@/generated/prisma/client";

/**
 * Who is making a request, as far as rights are concerned. It is rebuilt from
 * the database at every request, so a suspension or a revocation applies at
 * once. There are exactly three roles; a visitor and a registration session
 * are not roles.
 */
export type Principal =
  | { kind: "anonymous" }
  | { kind: "customer"; userId: string; sessionId: string }
  | {
      kind: "seller";
      userId: string;
      sessionId: string;
      sellerCompanyId: string;
      /** State of the seller account: what the seller may do follows from it. */
      companyStatus: SellerCompanyStatus;
    }
  | {
      kind: "admin";
      userId: string;
      sessionId: string;
      /**
       * `verified`: the second factor was passed in this session.
       * `required`: an authenticator app is set up but its code was not given yet.
       * `not_enrolled`: no authenticator app is set up yet.
       * Only `verified` gives administrator rights.
       */
      secondFactor: "verified" | "required" | "not_enrolled";
    }
  | {
      /** The restricted session of a seller registration, opened by the one-time code. */
      kind: "seller_onboarding";
      sessionId: string;
      sellerApplicationId: string;
    };

export type AccountPrincipal = Extract<Principal, { userId: string }>;
export type SellerPrincipal = Extract<Principal, { kind: "seller" }>;
export type AdminPrincipal = Extract<Principal, { kind: "admin" }>;

export const ANONYMOUS: Principal = { kind: "anonymous" };
