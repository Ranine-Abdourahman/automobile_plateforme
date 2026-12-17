import { describe, expect, it } from "vitest";
import { isAuthorizedScheduledCall } from "@/core/security/cron-auth";

// Fictitious secret, for these tests only.
const SECRET = "fictitious-cron-secret-1234567890";

describe("isAuthorizedScheduledCall (lot 25)", () => {
  it("accepts the host's call, which carries the secret as a bearer token", () => {
    expect(isAuthorizedScheduledCall(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });

  it.each([
    ["no header", null],
    ["an empty header", ""],
    ["the secret alone, without Bearer", SECRET],
    ["another secret", "Bearer another-fictitious-secret-123"],
    ["the secret with something added", `Bearer ${SECRET}x`],
  ])("refuses %s", (_label, header) => {
    expect(isAuthorizedScheduledCall(header, SECRET)).toBe(false);
  });

  it("refuses everything while no secret is configured", () => {
    expect(isAuthorizedScheduledCall("Bearer ", undefined)).toBe(false);
    expect(isAuthorizedScheduledCall("Bearer undefined", undefined)).toBe(false);
    expect(isAuthorizedScheduledCall("Bearer ", "")).toBe(false);
  });
});
