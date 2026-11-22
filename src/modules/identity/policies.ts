import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/core/errors/app-error";
import type { SellerCompanyStatus } from "@/generated/prisma/client";
import type { AdminPrincipal, Principal, SellerPrincipal } from "./principal";

/**
 * The permission matrix, in one place. Every page, action, route, download
 * and export asks these functions; nothing is decided by hiding a button.
 *
 * Reading the matrix:
 *   - a resource of another owner does not exist for the caller (404);
 *   - an own resource the account state does not allow is refused (403);
 *   - an administrator has rights only once the second factor is passed.
 */
export type SellerAccess = {
  /** See the registration dossier and its state. */
  viewDossier: boolean;
  /** Change the registration dossier. */
  editDossier: boolean;
  /** See past and current operations: listings, sales, payouts, documents. */
  viewOperations: boolean;
  /** Create or change a listing (always subject to moderation). */
  publish: boolean;
  /** Take part in a new sale. */
  sell: boolean;
};

/**
 * What a seller may do in each state of the seller account. A suspended or
 * rejected seller keeps a read-only access (decision BD-07 of 19 November
 * 2026); a pending seller is limited to its dossier.
 */
const SELLER_ACCESS: Record<SellerCompanyStatus, SellerAccess> = {
  REGISTRATION_IN_PROGRESS: { viewDossier: true, editDossier: true, viewOperations: false, publish: false, sell: false },
  PENDING_VALIDATION: { viewDossier: true, editDossier: false, viewOperations: false, publish: false, sell: false },
  CHANGES_REQUESTED: { viewDossier: true, editDossier: true, viewOperations: false, publish: false, sell: false },
  ACTIVE: { viewDossier: true, editDossier: true, viewOperations: true, publish: true, sell: true },
  SUSPENDED: { viewDossier: true, editDossier: false, viewOperations: true, publish: false, sell: false },
  REJECTED: { viewDossier: true, editDossier: false, viewOperations: true, publish: false, sell: false },
};

export function sellerAccessFor(status: SellerCompanyStatus): SellerAccess {
  return SELLER_ACCESS[status];
}

// Plain booleans, not type predicates: an administrator who has not passed the
// second factor is still an administrator, and must not be narrowed away.
function isVerifiedAdmin(principal: Principal): boolean {
  return principal.kind === "admin" && principal.secondFactor === "verified";
}

function sellerRight(principal: Principal, sellerCompanyId: string, right: keyof SellerAccess): boolean {
  return (
    principal.kind === "seller" &&
    principal.sellerCompanyId === sellerCompanyId &&
    sellerAccessFor(principal.companyStatus)[right]
  );
}

export const can = {
  /** Administrator rights: an administrator who passed the second factor in this session. */
  administer(principal: Principal): boolean {
    return isVerifiedAdmin(principal);
  },

  /** Create or change a listing of one's own company. */
  publishVehicle(principal: Principal): boolean {
    return principal.kind === "seller" && sellerAccessFor(principal.companyStatus).publish;
  },

  /** Take part in a new sale as the seller. */
  sell(principal: Principal): boolean {
    return principal.kind === "seller" && sellerAccessFor(principal.companyStatus).sell;
  },

  /** Read a listing, a sale, a payout or a document of this seller company. */
  viewSellerResource(principal: Principal, sellerCompanyId: string): boolean {
    return isVerifiedAdmin(principal) || sellerRight(principal, sellerCompanyId, "viewOperations");
  },

  /** Create or change something that belongs to this seller company. */
  manageSellerResource(principal: Principal, sellerCompanyId: string): boolean {
    return isVerifiedAdmin(principal) || sellerRight(principal, sellerCompanyId, "publish");
  },

  /** Read the registration dossier of this seller company. */
  viewSellerDossier(principal: Principal, sellerCompanyId: string): boolean {
    return isVerifiedAdmin(principal) || sellerRight(principal, sellerCompanyId, "viewDossier");
  },

  /** Change the registration dossier of this seller company. */
  editSellerDossier(principal: Principal, sellerCompanyId: string): boolean {
    return isVerifiedAdmin(principal) || sellerRight(principal, sellerCompanyId, "editDossier");
  },

  /** Read an order, a payment, a claim or a document of this customer. */
  viewCustomerResource(principal: Principal, customerId: string): boolean {
    return isVerifiedAdmin(principal) || (principal.kind === "customer" && principal.userId === customerId);
  },

  /** Act as this customer: order, pay, open a claim, change the profile. */
  manageCustomerResource(principal: Principal, customerId: string): boolean {
    return isVerifiedAdmin(principal) || (principal.kind === "customer" && principal.userId === customerId);
  },

  /** Reach the registration form of this seller application. */
  accessOnboarding(principal: Principal, sellerApplicationId: string): boolean {
    return (
      isVerifiedAdmin(principal) ||
      (principal.kind === "seller_onboarding" && principal.sellerApplicationId === sellerApplicationId)
    );
  },
};

/** Name of a right that concerns a resource of a given owner. */
type OwnedRight = Exclude<keyof typeof can, "administer" | "publishVehicle" | "sell">;

/** Which broader right makes the resource visible at all to the caller. */
const VISIBILITY: Record<OwnedRight, OwnedRight> = {
  viewSellerResource: "viewSellerDossier",
  manageSellerResource: "viewSellerDossier",
  viewSellerDossier: "viewSellerDossier",
  editSellerDossier: "viewSellerDossier",
  viewCustomerResource: "viewCustomerResource",
  manageCustomerResource: "viewCustomerResource",
  accessOnboarding: "accessOnboarding",
};

/**
 * Throws unless the caller has the right on the resource of that owner:
 * 401 without a session, 404 for a resource of someone else, 403 for an own
 * resource the account state does not allow.
 */
export function assertCan(right: OwnedRight, principal: Principal, ownerId: string): void {
  if (can[right](principal, ownerId)) return;
  if (principal.kind === "anonymous") throw new UnauthorizedError();
  if (!can[VISIBILITY[right]](principal, ownerId)) throw new NotFoundError();
  throw new ForbiddenError("L’état de votre compte ne permet pas cette action.");
}

/** Throws unless the caller is an administrator who passed the second factor. */
export function assertAdministrator(principal: Principal): asserts principal is AdminPrincipal {
  if (isVerifiedAdmin(principal)) return;
  if (principal.kind === "anonymous") throw new UnauthorizedError();
  if (principal.kind === "admin") {
    throw new ForbiddenError("Validez la double authentification pour accéder à l’administration.");
  }
  throw new NotFoundError();
}

/** Throws unless the caller is an active seller, the only state that may publish and sell. */
export function assertActiveSeller(principal: Principal): asserts principal is SellerPrincipal {
  if (principal.kind === "seller" && sellerAccessFor(principal.companyStatus).publish) return;
  if (principal.kind === "anonymous") throw new UnauthorizedError();
  if (principal.kind !== "seller") throw new NotFoundError();
  throw new ForbiddenError(
    principal.companyStatus === "SUSPENDED"
      ? "Votre compte vendeur est suspendu : vous pouvez consulter vos opérations, mais plus en créer."
      : "Votre compte vendeur n’est pas encore activé par notre équipe.",
  );
}
