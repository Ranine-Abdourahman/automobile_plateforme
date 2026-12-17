import { describe, expect, it } from "vitest";
import { parseEnv } from "@/core/config/env";

const DATABASE_URL = "postgresql://app:app@localhost:5434/marketplace_dev";

describe("parseEnv", () => {
  it("applies safe defaults when only the database is configured", () => {
    const env = parseEnv({ DATABASE_URL });

    expect(env).toEqual({
      NODE_ENV: "development",
      DATABASE_URL,
      LOG_LEVEL: undefined,
      MAIL_TRANSPORT: "disabled",
      SMTP_HOST: undefined,
      SMTP_PORT: undefined,
      SMTP_TLS: "starttls",
      SMTP_USER: undefined,
      SMTP_PASSWORD: undefined,
      MAIL_FROM: undefined,
      STORAGE_DRIVER: "disabled",
      STORAGE_LOCAL_DIR: ".storage",
      APP_URL: undefined,
      CRON_SECRET: undefined,
      BACKGROUND_ON_REQUEST: "off",
      SEARCH_INDEXING: "closed",
      AUTH_ENCRYPTION_KEY: undefined,
      TRUSTED_PROXY_HOPS: 0,
    });
  });

  it("keeps search engines out unless indexing is opened on purpose", () => {
    expect(parseEnv({ DATABASE_URL }).SEARCH_INDEXING).toBe("closed");
    expect(parseEnv({ DATABASE_URL, SEARCH_INDEXING: "open" }).SEARCH_INDEXING).toBe("open");
    expect(() => parseEnv({ DATABASE_URL, SEARCH_INDEXING: "yes" })).toThrowError(/SEARCH_INDEXING/);
  });

  it("trusts no forwarding proxy unless their number is declared", () => {
    expect(parseEnv({ DATABASE_URL }).TRUSTED_PROXY_HOPS).toBe(0);
    expect(parseEnv({ DATABASE_URL, TRUSTED_PROXY_HOPS: "" }).TRUSTED_PROXY_HOPS).toBe(0);
    expect(parseEnv({ DATABASE_URL, TRUSTED_PROXY_HOPS: "2" }).TRUSTED_PROXY_HOPS).toBe(2);
  });

  it.each(["-1", "1.5", "deux", "11"])("rejects %s as a number of forwarding proxies", (value) => {
    expect(() => parseEnv({ DATABASE_URL, TRUSTED_PROXY_HOPS: value })).toThrowError(/TRUSTED_PROXY_HOPS/);
  });

  it("names the missing variable when the database URL is absent", () => {
    expect(() => parseEnv({})).toThrowError(/DATABASE_URL/);
  });

  it("rejects a database URL that is not PostgreSQL", () => {
    expect(() => parseEnv({ DATABASE_URL: "mysql://app:app@localhost/db" })).toThrowError(/DATABASE_URL/);
  });

  it("treats an empty optional variable as absent", () => {
    const env = parseEnv({ DATABASE_URL, LOG_LEVEL: "", MAIL_TRANSPORT: "", STORAGE_DRIVER: "" });

    expect(env.LOG_LEVEL).toBeUndefined();
    expect(env.MAIL_TRANSPORT).toBe("disabled");
    expect(env.STORAGE_DRIVER).toBe("disabled");
  });

  it("rejects a mail transport that is not supported yet", () => {
    expect(() => parseEnv({ DATABASE_URL, MAIL_TRANSPORT: "smtp" })).toThrowError(/MAIL_TRANSPORT/);
  });

  it("accepts the local storage driver with its folder", () => {
    const env = parseEnv({ DATABASE_URL, STORAGE_DRIVER: "local", STORAGE_LOCAL_DIR: "var/files" });

    expect(env.STORAGE_DRIVER).toBe("local");
    expect(env.STORAGE_LOCAL_DIR).toBe("var/files");
  });

  it("accepts an encryption key of 32 bytes written in base 64", () => {
    const key = Buffer.alloc(32, 1).toString("base64");

    expect(parseEnv({ DATABASE_URL, AUTH_ENCRYPTION_KEY: key }).AUTH_ENCRYPTION_KEY).toBe(key);
  });

  it("rejects an encryption key of another length", () => {
    const short = Buffer.alloc(16, 1).toString("base64");

    expect(() => parseEnv({ DATABASE_URL, AUTH_ENCRYPTION_KEY: short })).toThrowError(/AUTH_ENCRYPTION_KEY/);
  });

  it("requires the encryption key in production, where administrators sign in with a second factor", () => {
    expect(() => parseEnv({ DATABASE_URL, NODE_ENV: "production" })).toThrowError(/AUTH_ENCRYPTION_KEY/);
  });

  it("requires the public address of the site in production, to build the links sent by e-mail", () => {
    const key = Buffer.alloc(32, 1).toString("base64");

    const production = { DATABASE_URL, NODE_ENV: "production", AUTH_ENCRYPTION_KEY: key, TRUSTED_PROXY_HOPS: "1" };

    expect(() => parseEnv(production)).toThrowError(/APP_URL/);
    expect(parseEnv({ ...production, APP_URL: "https://example.test" }).APP_URL).toBe("https://example.test");
  });

  it("makes production say how many forwarding proxies it has, even when the answer is none", () => {
    const key = Buffer.alloc(32, 1).toString("base64");
    const production = { DATABASE_URL, NODE_ENV: "production", AUTH_ENCRYPTION_KEY: key, APP_URL: "https://example.test" };

    expect(() => parseEnv(production)).toThrowError(/TRUSTED_PROXY_HOPS/);
    expect(parseEnv({ ...production, TRUSTED_PROXY_HOPS: "0" }).TRUSTED_PROXY_HOPS).toBe(0);
  });

  it("rejects a public address that is not an http address", () => {
    expect(() => parseEnv({ DATABASE_URL, APP_URL: "example.test" })).toThrowError(/APP_URL/);
  });

  it("starts without the encryption key outside production", () => {
    expect(parseEnv({ DATABASE_URL, NODE_ENV: "development" }).AUTH_ENCRYPTION_KEY).toBeUndefined();
  });

  it("never repeats a configured value in its error message", () => {
    const leaky = "mysql://app:s3cretPassw0rd@localhost/db";

    let message = "";
    try {
      parseEnv({ DATABASE_URL: leaky, LOG_LEVEL: "s3cretPassw0rd" });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toMatch(/DATABASE_URL/);
    expect(message).not.toContain("s3cretPassw0rd");
  });
});

describe("parseEnv, host without a permanent worker (lot 25)", () => {
  it("accepts the private Vercel Blob storage", () => {
    expect(parseEnv({ DATABASE_URL, STORAGE_DRIVER: "vercel-blob" }).STORAGE_DRIVER).toBe("vercel-blob");
  });

  it("refuses a scheduled-call secret too short to resist guessing", () => {
    expect(() => parseEnv({ DATABASE_URL, CRON_SECRET: "short" })).toThrowError(/CRON_SECRET/);
    expect(parseEnv({ DATABASE_URL, CRON_SECRET: "fictitious-cron-secret-1234" }).CRON_SECRET).toBe("fictitious-cron-secret-1234");
  });

  it("starts background passes after pages only when asked", () => {
    expect(parseEnv({ DATABASE_URL, BACKGROUND_ON_REQUEST: "on" }).BACKGROUND_ON_REQUEST).toBe("on");
    expect(() => parseEnv({ DATABASE_URL, BACKGROUND_ON_REQUEST: "yes" })).toThrowError(/BACKGROUND_ON_REQUEST/);
  });
});
