import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ServiceUnavailableError, ValidationError } from "@/core/errors/app-error";
import { createLocalStorage } from "@/core/storage/local-storage";
import { createDisabledStorage } from "@/core/storage/object-storage";

let rootDir: string;

beforeEach(async () => {
  rootDir = await mkdtemp(path.join(tmpdir(), "marketplace-storage-"));
});

afterEach(async () => {
  await rm(rootDir, { recursive: true, force: true });
});

describe("local storage", () => {
  it("returns the bytes that were stored", async () => {
    const storage = createLocalStorage(rootDir);
    const bytes = Buffer.from([0, 1, 2, 250, 255]);

    await storage.put("sellers/s_1/licence.pdf", bytes);

    expect(await storage.get("sellers/s_1/licence.pdf")).toEqual(bytes);
  });

  it("returns null for an object that does not exist", async () => {
    const storage = createLocalStorage(rootDir);

    expect(await storage.get("sellers/s_1/missing.pdf")).toBeNull();
  });

  it("refuses to overwrite an existing object", async () => {
    const storage = createLocalStorage(rootDir);
    await storage.put("orders/o_1/receipt.pdf", Buffer.from("first"));

    await expect(storage.put("orders/o_1/receipt.pdf", Buffer.from("second"))).rejects.toBeInstanceOf(ConflictError);
    expect((await storage.get("orders/o_1/receipt.pdf"))?.toString()).toBe("first");
  });

  it("deletes an object and tolerates deleting it twice", async () => {
    const storage = createLocalStorage(rootDir);
    await storage.put("media/m_1.jpg", Buffer.from("x"));

    await storage.delete("media/m_1.jpg");
    await storage.delete("media/m_1.jpg");

    expect(await storage.get("media/m_1.jpg")).toBeNull();
  });

  it("reports a conflict when a key would need an existing object to be a folder", async () => {
    const storage = createLocalStorage(rootDir);
    await storage.put("orders/o_1", Buffer.from("x"));

    await expect(storage.put("orders/o_1/receipt.pdf", Buffer.from("y"))).rejects.toBeInstanceOf(ConflictError);
  });

  it.each([
    "../outside.txt",
    "/etc/passwd",
    "a/../../b.txt",
    "a\\b.txt",
    "",
    "a//b.txt",
    "a/./b.txt",
    "C:/x.txt",
    // Names that Windows or macOS would silently map to another file.
    "docs/Licence.pdf",
    "docs/licence.",
    "docs/nul",
    "docs/con.txt",
    "com1/scan.pdf",
    "docs/lpt9.log",
  ])("rejects the unsafe key %j",
    async (key) => {
      const storage = createLocalStorage(rootDir);

      await expect(storage.put(key, Buffer.from("x"))).rejects.toBeInstanceOf(ValidationError);
      await expect(storage.get(key)).rejects.toBeInstanceOf(ValidationError);
    },
  );
});

describe("disabled storage", () => {
  it("fails explicitly instead of pretending to store", async () => {
    const storage = createDisabledStorage();

    await expect(storage.put("a.txt", Buffer.from("x"))).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(storage.get("a.txt")).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(storage.delete("a.txt")).rejects.toBeInstanceOf(ServiceUnavailableError);
  });
});
