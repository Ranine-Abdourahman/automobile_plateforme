import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import {
  SQLSTATE,
  createAdmin,
  createApplication,
  createCustomer,
  createPayoutDetails,
  createSeller,
  minutesFromNow,
  violation,
} from "../fixtures";

const db = getDb();
const HASH = "a".repeat(64);

describe("users", () => {
  it("refuses an e-mail that is not trimmed and lower case, so that uniqueness ignores case", async () => {
    const refused = await violation(createAdmin({ email: "Admin@Example.test" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "users_email_normalized_check" });
  });

  it("refuses a second account with the same e-mail", async () => {
    await createAdmin({ email: "same@example.test" });

    const refused = await violation(createCustomer({ email: "same@example.test" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "users_email_key" });
  });

  it("refuses a seller account that belongs to no company", async () => {
    const refused = await violation(
      db.user.create({ data: { email: "seul@example.test", role: "SELLER", fullName: "Vendeur sans société" } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "users_role_company_check" });
  });

  it("refuses to attach a customer or an administrator to a seller company", async () => {
    const seller = await createSeller();

    const refused = await violation(createAdmin({ sellerCompanyId: seller.id }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "users_role_company_check" });
  });

  it("never lets the role of an account change", async () => {
    const admin = await createAdmin();

    const refused = await violation(db.user.update({ where: { id: admin.id }, data: { role: "CUSTOMER" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "users_write_once" });
  });

  it("refuses a phone number without its country calling code", async () => {
    const refused = await violation(createAdmin({ phone: "77 00 00 00" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "users_phone_format_check" });
  });
});

describe("customer profiles", () => {
  it("exist only for a customer account", async () => {
    const admin = await createAdmin();

    const refused = await violation(db.customerProfile.create({ data: { userId: admin.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "customer_profiles_user_id_user_role_fkey" });
  });

  it("cannot claim another role than customer", async () => {
    const admin = await createAdmin();

    const refused = await violation(db.customerProfile.create({ data: { userId: admin.id, userRole: "ADMIN" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "customer_profiles_role_check" });
  });
});

describe("seller applications", () => {
  it("refuses a second active application for the same e-mail", async () => {
    await createApplication({ email: "garage@example.test" });

    const refused = await violation(createApplication({ email: "garage@example.test" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "seller_applications_active_email_key" });
  });

  it("accepts a new application once the previous one was rejected", async () => {
    const admin = await createAdmin();
    await createApplication({
      email: "garage@example.test",
      status: "REJECTED",
      decidedById: admin.id,
      decidedAt: new Date(),
      decisionReason: "Dossier incomplet",
    });

    await createApplication({ email: "garage@example.test" });

    expect(await db.sellerApplication.count({ where: { email: "garage@example.test" } })).toBe(2);
  });

  it("refuses an e-mail that is not trimmed and lower case", async () => {
    const refused = await violation(createApplication({ email: " Garage@Example.test" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_applications_email_normalized_check" });
  });

  it("refuses a phone number without its country calling code", async () => {
    const refused = await violation(createApplication({ phone: "77000000" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_applications_phone_format_check" });
  });

  it("refuses an acceptance or a rejection without its author and date", async () => {
    const refused = await violation(createApplication({ status: "ACCEPTED" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_applications_decision_check" });
  });

  it("refuses a rejection without a reason", async () => {
    const admin = await createAdmin();

    const refused = await violation(createApplication({ status: "REJECTED", decidedById: admin.id, decidedAt: new Date() }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_applications_rejection_reason_check" });
  });

  it("keeps what the candidate submitted as it was", async () => {
    const application = await createApplication();

    const refused = await violation(
      db.sellerApplication.update({ where: { id: application.id }, data: { email: "autre@example.test" } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_applications_write_once" });
  });
});

describe("seller invitations", () => {
  async function invitationData(overrides: Record<string, unknown> = {}) {
    const admin = await createAdmin();
    const application = await createApplication({ status: "ACCEPTED", decidedById: admin.id, decidedAt: new Date() });
    return {
      applicationId: application.id,
      tokenHash: HASH,
      expiresAt: minutesFromNow(60),
      createdById: admin.id,
      ...overrides,
    };
  }

  it("allows one usable invitation per application at a time", async () => {
    const data = await invitationData();
    await db.sellerInvitation.create({ data });

    const refused = await violation(db.sellerInvitation.create({ data: { ...data, tokenHash: "b".repeat(64) } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "seller_invitations_live_application_key" });
  });

  it("allows a new invitation once the previous one is revoked", async () => {
    const data = await invitationData();
    const first = await db.sellerInvitation.create({ data });
    await db.sellerInvitation.update({
      where: { id: first.id },
      data: { status: "REVOKED", revokedAt: new Date(), revokedById: data.createdById },
    });

    await db.sellerInvitation.create({ data: { ...data, tokenHash: "b".repeat(64) } });

    expect(await db.sellerInvitation.count({ where: { applicationId: data.applicationId } })).toBe(2);
  });

  it("refuses a token stored in clear instead of its hash", async () => {
    const refused = await violation(db.sellerInvitation.create({ data: await invitationData({ tokenHash: "123456" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_invitations_token_hash_check" });
  });

  it("refuses the same link for two applications", async () => {
    await db.sellerInvitation.create({ data: await invitationData() });

    const refused = await violation(db.sellerInvitation.create({ data: await invitationData() }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "seller_invitations_token_hash_key" });
  });

  it("refuses a consumed invitation without the date it was consumed", async () => {
    const refused = await violation(db.sellerInvitation.create({ data: await invitationData({ status: "CONSUMED" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_invitations_consumed_check" });
  });

  it("refuses a revocation without its author", async () => {
    const refused = await violation(
      db.sellerInvitation.create({ data: await invitationData({ status: "REVOKED", revokedAt: new Date() }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_invitations_revoked_check" });
  });

  it("cannot be moved to another application", async () => {
    const invitation = await db.sellerInvitation.create({ data: await invitationData() });
    const other = await createApplication();

    const refused = await violation(
      db.sellerInvitation.update({ where: { id: invitation.id }, data: { applicationId: other.id } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_invitations_write_once" });
  });
});

describe("one-time codes", () => {
  async function challengeData(overrides: Record<string, unknown> = {}) {
    const admin = await createAdmin();
    const application = await createApplication({ status: "ACCEPTED", decidedById: admin.id, decidedAt: new Date() });
    const invitation = await db.sellerInvitation.create({
      data: { applicationId: application.id, tokenHash: HASH, expiresAt: minutesFromNow(60), createdById: admin.id },
    });
    return {
      purpose: "SELLER_INVITATION" as const,
      invitationId: invitation.id,
      email: application.email,
      codeHash: HASH,
      maxAttempts: 5,
      expiresAt: minutesFromNow(10),
      ...overrides,
    };
  }

  it("refuses a code stored in clear instead of its hash", async () => {
    const refused = await violation(db.otpChallenge.create({ data: await challengeData({ codeHash: "482913" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "otp_challenges_code_hash_check" });
  });

  it("allows one live code per invitation: sending a new one requires invalidating the old one", async () => {
    const data = await challengeData();
    await db.otpChallenge.create({ data });

    const refused = await violation(db.otpChallenge.create({ data }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "otp_challenges_live_invitation_key" });
  });

  it("accepts a new code once the old one is invalidated", async () => {
    const data = await challengeData();
    const old = await db.otpChallenge.create({ data });
    await db.otpChallenge.update({ where: { id: old.id }, data: { invalidatedAt: new Date() } });

    await db.otpChallenge.create({ data });

    expect(await db.otpChallenge.count()).toBe(2);
  });

  it("refuses more attempts than the allowed maximum", async () => {
    const challenge = await db.otpChallenge.create({ data: await challengeData({ maxAttempts: 3, attempts: 3 }) });

    const refused = await violation(
      db.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "otp_challenges_attempts_check" });
  });

  it("refuses a code that targets nothing", async () => {
    const refused = await violation(db.otpChallenge.create({ data: await challengeData({ invitationId: null }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "otp_challenges_target_check" });
  });

  it("never lets a stored code be replaced or revived", async () => {
    const challenge = await db.otpChallenge.create({ data: await challengeData({ consumedAt: new Date() }) });

    const refused = await violation(db.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: null } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "otp_challenges_write_once" });
  });
});

describe("seller companies", () => {
  it("come from one application, and an application gives one company", async () => {
    const seller = await createSeller();

    const refused = await violation(
      db.sellerCompany.create({
        data: { applicationId: seller.company.applicationId, legalName: "Doublon", contactEmail: "doublon@example.test" },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "seller_companies_application_id_key" });
  });

  it("cannot be active without the administrator and the date of the final validation", async () => {
    const application = await createApplication();

    const refused = await violation(
      db.sellerCompany.create({
        data: {
          applicationId: application.id,
          status: "ACTIVE",
          legalName: "Sans validation",
          contactEmail: application.email,
          submittedAt: new Date(),
        },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_companies_activation_check" });
  });

  it("cannot await the final validation without having been submitted", async () => {
    const application = await createApplication();

    const refused = await violation(
      db.sellerCompany.create({
        data: {
          applicationId: application.id,
          status: "PENDING_VALIDATION",
          legalName: "Non soumis",
          contactEmail: application.email,
        },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_companies_submission_check" });
  });

  it("keeps the author and the date of its activation: it is activated once", async () => {
    const seller = await createSeller();
    const otherAdmin = await createAdmin();

    const refused = await violation(
      db.sellerCompany.update({ where: { id: seller.id }, data: { activatedById: otherAdmin.id } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_companies_write_once" });
  });

  it("can be suspended without losing its history", async () => {
    const seller = await createSeller();

    const suspended = await db.sellerCompany.update({ where: { id: seller.id }, data: { status: "SUSPENDED" } });

    expect(suspended.activatedAt).toEqual(seller.company.activatedAt);
  });

});

describe("seller payout details", () => {
  it("have at most one validated version per seller", async () => {
    const seller = await createSeller();
    const validated = { status: "VALIDATED" as const, validatedById: seller.admin.id, validatedAt: new Date() };
    await createPayoutDetails(seller, validated);

    const refused = await violation(createPayoutDetails(seller, validated));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "seller_payout_details_validated_company_key" });
  });

  it("cannot be validated without the administrator who validated them", async () => {
    const seller = await createSeller();

    const refused = await violation(createPayoutDetails(seller, { status: "VALIDATED" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_payout_details_validation_check" });
  });

  it("never change: new details are a new version awaiting validation", async () => {
    const seller = await createSeller();
    const details = await createPayoutDetails(seller);

    const refused = await violation(
      db.sellerPayoutDetails.update({ where: { id: details.id }, data: { accountIdentifier: "AUTRE-COMPTE" } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_payout_details_write_once" });
  });
});
