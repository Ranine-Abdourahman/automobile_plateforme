import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { API_POLICY, buildPagePolicy, generateNonce } from "@/core/security/content-security-policy";
import { isPrivatePath, proxy } from "@/proxy";

const directive = (policy: string, name: string) =>
  policy
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `)) ?? "";

describe("content security policy of the pages", () => {
  it("refuses inline scripts and styles in production: only those carrying the nonce run", () => {
    const policy = buildPagePolicy({ nonce: "abc123", development: false });

    expect(directive(policy, "script-src")).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(directive(policy, "style-src")).toBe("style-src 'self' 'nonce-abc123'");
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
  });

  it("allows in development only what the error overlay needs", () => {
    const policy = buildPagePolicy({ nonce: "abc123", development: true });

    expect(directive(policy, "script-src")).toContain("'unsafe-eval'");
    expect(directive(policy, "script-src")).not.toContain("unsafe-inline");
    expect(directive(policy, "style-src")).toBe("style-src 'self' 'unsafe-inline'");
  });

  it("uses a new unpredictable nonce for every request", () => {
    const nonces = new Set(Array.from({ length: 50 }, generateNonce));

    expect(nonces.size).toBe(50);
    expect([...nonces].every((nonce) => Buffer.from(nonce, "base64").length === 16)).toBe(true);
  });

  it("allows nothing inline on the API routes", () => {
    expect(API_POLICY).not.toContain("unsafe-inline");
    expect(API_POLICY).toContain("frame-ancestors 'none'");
  });
});

describe("proxy", () => {
  const request = (path: string, cookie?: string) =>
    new NextRequest(new URL(path, "http://localhost:3000"), { headers: cookie ? { cookie } : {} });

  it("sends the policy with the nonce it gives to Next.js", () => {
    const response = proxy(request("/vehicules"));
    const policy = response.headers.get("Content-Security-Policy") ?? "";
    const forwarded = response.headers.get("x-middleware-request-x-nonce");

    expect(forwarded).toBeTruthy();
    expect(policy).toContain(`'nonce-${forwarded}'`);
  });

  it("gives each request its own nonce", () => {
    const first = proxy(request("/")).headers.get("Content-Security-Policy");
    const second = proxy(request("/")).headers.get("Content-Security-Policy");

    expect(first).not.toBe(second);
  });

  it("sends a visitor without session cookie from a private page to the sign-in page", () => {
    const response = proxy(request("/vendeur/annonces"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/connexion");
  });

  it("lets a request with a session cookie reach the private page, which checks it against the database", () => {
    const response = proxy(request("/admin", "session=quelque-chose"));

    expect(response.headers.get("location")).toBeNull();
  });

  it("leaves public pages open, including those whose name only starts like a private one", () => {
    expect(isPrivatePath("/vehicules")).toBe(false);
    expect(isPrivatePath("/comptes-rendus")).toBe(false);
    expect(isPrivatePath("/compte")).toBe(true);
    expect(isPrivatePath("/securite/x")).toBe(true);
  });
});
