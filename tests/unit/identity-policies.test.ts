import { describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/core/errors/app-error";
import { type Principal, assertActiveSeller, assertAdministrator, assertCan, can, sellerAccessFor } from "@/modules/identity";

const SELLER_A = "018f0000-0000-7000-8000-00000000000a";
const SELLER_B = "018f0000-0000-7000-8000-00000000000b";
const CUSTOMER_A = "018f0000-0000-7000-8000-0000000000ca";
const CUSTOMER_B = "018f0000-0000-7000-8000-0000000000cb";
const APPLICATION_A = "018f0000-0000-7000-8000-0000000000aa";
const APPLICATION_B = "018f0000-0000-7000-8000-0000000000ab";

const anonymous: Principal = { kind: "anonymous" };
const customer = (userId = CUSTOMER_A): Principal => ({ kind: "customer", userId, sessionId: "s" });
const seller = (
  companyStatus: Extract<Principal, { kind: "seller" }>["companyStatus"] = "ACTIVE",
  sellerCompanyId = SELLER_A,
): Principal => ({ kind: "seller", userId: "u", sessionId: "s", sellerCompanyId, companyStatus });
const admin = (secondFactor: Extract<Principal, { kind: "admin" }>["secondFactor"] = "verified"): Principal => ({
  kind: "admin",
  userId: "admin",
  sessionId: "s",
  secondFactor,
});
const onboarding = (sellerApplicationId = APPLICATION_A): Principal => ({
  kind: "seller_onboarding",
  sessionId: "s",
  sellerApplicationId,
});

describe("seller account states", () => {
  it.each([
    ["REGISTRATION_IN_PROGRESS", { viewDossier: true, editDossier: true, viewOperations: false, publish: false, sell: false }],
    ["PENDING_VALIDATION", { viewDossier: true, editDossier: false, viewOperations: false, publish: false, sell: false }],
    ["CHANGES_REQUESTED", { viewDossier: true, editDossier: true, viewOperations: false, publish: false, sell: false }],
    ["ACTIVE", { viewDossier: true, editDossier: true, viewOperations: true, publish: true, sell: true }],
    ["SUSPENDED", { viewDossier: true, editDossier: false, viewOperations: true, publish: false, sell: false }],
    ["REJECTED", { viewDossier: true, editDossier: false, viewOperations: true, publish: false, sell: false }],
  ] as const)("%s gives exactly the rights of the matrix", (status, rights) => {
    expect(sellerAccessFor(status)).toEqual(rights);
  });
});

describe("publishing and selling", () => {
  it("is open to an active seller only", () => {
    expect(can.publishVehicle(seller("ACTIVE"))).toBe(true);
    expect(can.sell(seller("ACTIVE"))).toBe(true);
  });

  it.each(["REGISTRATION_IN_PROGRESS", "PENDING_VALIDATION", "CHANGES_REQUESTED", "SUSPENDED", "REJECTED"] as const)(
    "is refused to a seller whose account is %s",
    (status) => {
      expect(can.publishVehicle(seller(status))).toBe(false);
      expect(can.sell(seller(status))).toBe(false);
    },
  );

  it("is refused to a customer, to a visitor and to a registration session", () => {
    for (const principal of [customer(), anonymous, onboarding()]) {
      expect(can.publishVehicle(principal)).toBe(false);
      expect(can.sell(principal)).toBe(false);
    }
  });
});

describe("resources of a seller", () => {
  it("are read and changed by that seller when active", () => {
    expect(can.viewSellerResource(seller("ACTIVE", SELLER_A), SELLER_A)).toBe(true);
    expect(can.manageSellerResource(seller("ACTIVE", SELLER_A), SELLER_A)).toBe(true);
  });

  it("are never reached by another seller", () => {
    expect(can.viewSellerResource(seller("ACTIVE", SELLER_B), SELLER_A)).toBe(false);
    expect(can.manageSellerResource(seller("ACTIVE", SELLER_B), SELLER_A)).toBe(false);
  });

  it.each(["SUSPENDED", "REJECTED"] as const)("stay readable but frozen for a %s seller", (status) => {
    expect(can.viewSellerResource(seller(status), SELLER_A)).toBe(true);
    expect(can.manageSellerResource(seller(status), SELLER_A)).toBe(false);
  });

  it.each(["REGISTRATION_IN_PROGRESS", "PENDING_VALIDATION", "CHANGES_REQUESTED"] as const)(
    "do not exist yet for a seller whose account is %s: only the dossier does",
    (status) => {
      expect(can.viewSellerResource(seller(status), SELLER_A)).toBe(false);
      expect(can.manageSellerResource(seller(status), SELLER_A)).toBe(false);
      expect(can.viewSellerDossier(seller(status), SELLER_A)).toBe(true);
    },
  );

  it("are never reached by a customer, a visitor or a registration session", () => {
    for (const principal of [customer(), anonymous, onboarding()]) {
      expect(can.viewSellerResource(principal, SELLER_A)).toBe(false);
      expect(can.viewSellerDossier(principal, SELLER_A)).toBe(false);
    }
  });

  it("are all open to an administrator who passed the second factor", () => {
    expect(can.viewSellerResource(admin(), SELLER_A)).toBe(true);
    expect(can.manageSellerResource(admin(), SELLER_A)).toBe(true);
    expect(can.viewSellerDossier(admin(), SELLER_A)).toBe(true);
  });
});

describe("the dossier of a seller", () => {
  it("is edited by its seller while the registration is in progress or corrections are requested", () => {
    expect(can.editSellerDossier(seller("REGISTRATION_IN_PROGRESS"), SELLER_A)).toBe(true);
    expect(can.editSellerDossier(seller("CHANGES_REQUESTED"), SELLER_A)).toBe(true);
    expect(can.editSellerDossier(seller("PENDING_VALIDATION"), SELLER_A)).toBe(false);
    expect(can.editSellerDossier(seller("SUSPENDED"), SELLER_A)).toBe(false);
  });

  it("is never edited by another seller", () => {
    expect(can.editSellerDossier(seller("REGISTRATION_IN_PROGRESS", SELLER_B), SELLER_A)).toBe(false);
  });
});

describe("resources of a customer", () => {
  it("are reached by that customer", () => {
    expect(can.viewCustomerResource(customer(CUSTOMER_A), CUSTOMER_A)).toBe(true);
    expect(can.manageCustomerResource(customer(CUSTOMER_A), CUSTOMER_A)).toBe(true);
  });

  it("are never reached by another customer, a seller, a visitor or a registration session", () => {
    for (const principal of [customer(CUSTOMER_B), seller(), anonymous, onboarding()]) {
      expect(can.viewCustomerResource(principal, CUSTOMER_A)).toBe(false);
      expect(can.manageCustomerResource(principal, CUSTOMER_A)).toBe(false);
    }
  });
});

describe("the registration session opened by the one-time code", () => {
  it("reaches its own application and no other", () => {
    expect(can.accessOnboarding(onboarding(APPLICATION_A), APPLICATION_A)).toBe(true);
    expect(can.accessOnboarding(onboarding(APPLICATION_A), APPLICATION_B)).toBe(false);
  });

  it("is not an account: it administers nothing and owns nothing", () => {
    expect(can.administer(onboarding())).toBe(false);
    expect(can.viewSellerResource(onboarding(), SELLER_A)).toBe(false);
    expect(can.viewCustomerResource(onboarding(), CUSTOMER_A)).toBe(false);
  });

  it("is not opened by an ordinary account", () => {
    expect(can.accessOnboarding(seller(), APPLICATION_A)).toBe(false);
    expect(can.accessOnboarding(customer(), APPLICATION_A)).toBe(false);
  });
});

describe("administration", () => {
  it("needs the second factor in the session", () => {
    expect(can.administer(admin("verified"))).toBe(true);
    expect(can.administer(admin("required"))).toBe(false);
    expect(can.administer(admin("not_enrolled"))).toBe(false);
  });

  it("gives an administrator without the second factor no access to anyone's data", () => {
    for (const secondFactor of ["required", "not_enrolled"] as const) {
      expect(can.viewSellerResource(admin(secondFactor), SELLER_A)).toBe(false);
      expect(can.viewCustomerResource(admin(secondFactor), CUSTOMER_A)).toBe(false);
      expect(can.accessOnboarding(admin(secondFactor), APPLICATION_A)).toBe(false);
    }
  });

  it("is closed to every other kind of session", () => {
    for (const principal of [customer(), seller(), anonymous, onboarding()]) {
      expect(can.administer(principal)).toBe(false);
    }
  });
});

describe("refusals", () => {
  it("ask a visitor to sign in", () => {
    expect(() => assertCan("viewCustomerResource", anonymous, CUSTOMER_A)).toThrowError(UnauthorizedError);
    expect(() => assertAdministrator(anonymous)).toThrowError(UnauthorizedError);
    expect(() => assertActiveSeller(anonymous)).toThrowError(UnauthorizedError);
  });

  it("answer that the resource of someone else does not exist, rather than that it is forbidden", () => {
    expect(() => assertCan("viewCustomerResource", customer(CUSTOMER_B), CUSTOMER_A)).toThrowError(NotFoundError);
    expect(() => assertCan("manageSellerResource", seller("ACTIVE", SELLER_B), SELLER_A)).toThrowError(NotFoundError);
    expect(() => assertCan("accessOnboarding", onboarding(APPLICATION_B), APPLICATION_A)).toThrowError(NotFoundError);
    expect(() => assertAdministrator(customer())).toThrowError(NotFoundError);
  });

  it("answer that the action is forbidden when the resource is one's own but the account state does not allow it", () => {
    expect(() => assertCan("manageSellerResource", seller("SUSPENDED"), SELLER_A)).toThrowError(ForbiddenError);
    expect(() => assertCan("editSellerDossier", seller("PENDING_VALIDATION"), SELLER_A)).toThrowError(ForbiddenError);
    expect(() => assertActiveSeller(seller("SUSPENDED"))).toThrowError(/suspendu/);
    expect(() => assertActiveSeller(seller("PENDING_VALIDATION"))).toThrowError(/pas encore activé/);
  });

  it("send an administrator back to the second factor", () => {
    expect(() => assertAdministrator(admin("required"))).toThrowError(ForbiddenError);
    expect(() => assertAdministrator(admin("verified"))).not.toThrow();
  });

  it("let the owner through", () => {
    expect(() => assertCan("viewCustomerResource", customer(CUSTOMER_A), CUSTOMER_A)).not.toThrow();
    expect(() => assertCan("viewSellerResource", seller("SUSPENDED"), SELLER_A)).not.toThrow();
    expect(() => assertActiveSeller(seller("ACTIVE"))).not.toThrow();
  });
});
