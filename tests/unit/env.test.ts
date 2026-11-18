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
      STORAGE_DRIVER: "disabled",
      STORAGE_LOCAL_DIR: ".storage",
    });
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
