import { describe, expect, it } from "vitest";
import { hashPassword, passwordNeedsRehash, verifyPassword } from "@/core/security/password-hash";
import { decryptSecret, encryptSecret } from "@/core/security/secret-box";
import { generateToken, hashToken } from "@/core/security/tokens";
import { generateTotpSecret, totpCode, totpUri, verifyTotp } from "@/core/security/totp";

describe("password hashing", () => {
  it("stores a salted scrypt hash, never the password", async () => {
    const hash = await hashPassword("correct horse battery staple");

    expect(hash).toMatch(/^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    expect(hash).not.toContain("correct horse");
  });

  it("gives two different hashes to the same password", async () => {
    const [first, second] = await Promise.all([hashPassword("same password"), hashPassword("same password")]);

    expect(first).not.toBe(second);
  });

  it("accepts the right password and refuses any other", async () => {
    const hash = await hashPassword("correct horse battery staple");

    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(await verifyPassword("correct horse battery stapl", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });

  it.each(["", "plain-text-password", "scrypt$abc", "scrypt$32768$8$3$salt", "bcrypt$10$abc$def"])(
    "refuses a stored value that is not one of its hashes (%j)",
    async (stored) => {
      expect(await verifyPassword("anything", stored)).toBe(false);
    },
  );

  it("refuses parameters weaker or absurdly larger than its own, whatever the stored value claims", async () => {
    const hash = await hashPassword("some password");
    const [, , r, p, salt, key] = hash.split("$");

    expect(await verifyPassword("some password", `scrypt$2$${r}$${p}$${salt}$${key}`)).toBe(false);
    expect(await verifyPassword("some password", `scrypt$1073741824$${r}$${p}$${salt}$${key}`)).toBe(false);
  });
});

describe("tokens", () => {
  it("are long, random and safe in a URL", () => {
    const tokens = Array.from({ length: 200 }, () => generateToken());

    expect(new Set(tokens).size).toBe(200);
    expect(tokens.every((token) => /^[A-Za-z0-9_-]{43}$/.test(token))).toBe(true);
  });

  it("are stored as a SHA-256 hash, which the database accepts", () => {
    const token = generateToken();

    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toBe(hashToken(`${token}x`));
  });
});

describe("time-based one-time codes", () => {
  // Test vectors of RFC 6238 (SHA-1), truncated to six digits.
  const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

  it.each([
    [59, "287082"],
    [1_111_111_109, "081804"],
    [1_111_111_111, "050471"],
    [1_234_567_890, "005924"],
    [2_000_000_000, "279037"],
    [20_000_000_000, "353130"],
  ])("computes the code of the standard at second %d", (second, code) => {
    expect(totpCode(RFC_SECRET, second * 1000)).toBe(code);
  });

  it("accepts the current code and the neighbouring ones, to tolerate a clock that drifts", () => {
    const now = 1_234_567_890_000;

    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now), now)).toBe(Math.floor(now / 30_000));
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now - 30_000), now)).toBe(Math.floor(now / 30_000) - 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now + 30_000), now)).toBe(Math.floor(now / 30_000) + 1);
  });

  it("refuses an older code, a wrong code and anything that is not six digits", () => {
    const now = 1_234_567_890_000;

    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now - 90_000), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "000000", now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "12345", now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "abcdef", now)).toBeNull();
  });

  it("refuses a code already used: only a later step is accepted", () => {
    const now = 1_234_567_890_000;
    const step = Math.floor(now / 30_000);

    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now), now, step)).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now + 30_000), now, step)).toBe(step + 1);
  });

  it("generates a secret an authenticator app can read", () => {
    const secret = generateTotpSecret();

    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(generateTotpSecret()).not.toBe(secret);
  });

  it("describes the account for the authenticator app", () => {
    const uri = new URL(totpUri({ secret: RFC_SECRET, account: "admin@example.test", issuer: "Marketplace automobile" }));

    expect(uri.protocol).toBe("otpauth:");
    expect(decodeURIComponent(uri.pathname)).toBe("/Marketplace automobile:admin@example.test");
    expect(uri.searchParams.get("secret")).toBe(RFC_SECRET);
    expect(uri.searchParams.get("issuer")).toBe("Marketplace automobile");
  });
});

describe("secret encryption", () => {
  const key = Buffer.alloc(32, 7).toString("base64");

  it("gives back the secret with the right key, and never stores it in clear", () => {
    const boxed = encryptSecret("GEZDGNBVGY3TQOJQ", key);

    expect(boxed).toMatch(/^v1\./);
    expect(boxed).not.toContain("GEZDGNBVGY3TQOJQ");
    expect(decryptSecret(boxed, key)).toBe("GEZDGNBVGY3TQOJQ");
  });

  it("encrypts the same secret differently each time", () => {
    expect(encryptSecret("same", key)).not.toBe(encryptSecret("same", key));
  });

  it("refuses another key, and a value that was altered", () => {
    const boxed = encryptSecret("secret", key);
    const otherKey = Buffer.alloc(32, 9).toString("base64");
    const altered = `${boxed.slice(0, -2)}${boxed.endsWith("A") ? "B" : "A"}A`;

    expect(() => decryptSecret(boxed, otherKey)).toThrowError();
    expect(() => decryptSecret(altered, key)).toThrowError();
  });

  it("refuses a key that is not 32 bytes", () => {
    expect(() => encryptSecret("secret", Buffer.alloc(16).toString("base64"))).toThrowError(/32/);
  });
});

describe("raising the cost of password hashing", () => {
  it("keeps accepting the hashes written before, and marks them for an upgrade at the next sign-in", async () => {
    const hash = await hashPassword("some password");

    expect(passwordNeedsRehash(hash)).toBe(false);
    expect(passwordNeedsRehash(hash, { cost: 65_536, blockSize: 8, parallelism: 3 })).toBe(true);
    expect(passwordNeedsRehash(hash, { cost: 32_768, blockSize: 8, parallelism: 4 })).toBe(true);
  });

  it("asks for an upgrade of anything it does not recognise", () => {
    expect(passwordNeedsRehash("plain-text-password")).toBe(true);
  });
});

describe("secret encryption bound to its owner", () => {
  const key = Buffer.alloc(32, 7).toString("base64");

  it("gives the secret back only for the account it was encrypted for", () => {
    const boxed = encryptSecret("GEZDGNBVGY3TQOJQ", key, "user-a");

    expect(decryptSecret(boxed, key, "user-a")).toBe("GEZDGNBVGY3TQOJQ");
    expect(() => decryptSecret(boxed, key, "user-b")).toThrowError();
    expect(() => decryptSecret(boxed, key)).toThrowError();
  });

  it("refuses a value whose authentication tag was shortened", () => {
    const [version, iv, tag = "", ciphertext] = encryptSecret("secret", key).split(".");
    const shortened = [version, iv, tag.slice(0, 6), ciphertext].join(".");

    expect(() => decryptSecret(shortened, key)).toThrowError();
  });
});
