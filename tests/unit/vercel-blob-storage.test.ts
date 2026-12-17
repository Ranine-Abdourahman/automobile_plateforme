/**
 * Lot 25: the Vercel Blob driver of the private storage, against a stand-in
 * for the service (no network). Files are private, never overwritten, read
 * back whole, and the keys follow the same rules as the local folder.
 */
import { BlobNotFoundError } from "@vercel/blob";
import { describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "@/core/errors/app-error";
import { type VercelBlobClient, createVercelBlobStorage } from "@/core/storage/vercel-blob-storage";

function fakeBlobService() {
  const files = new Map<string, Buffer>();
  const calls: { op: string; key: string; options?: unknown }[] = [];
  const client = {
    async head(key: string) {
      calls.push({ op: "head", key });
      if (!files.has(key)) throw new BlobNotFoundError();
      return {} as never;
    },
    async put(key: string, body: unknown, options: unknown) {
      calls.push({ op: "put", key, options });
      files.set(key, Buffer.from(body as Buffer));
      return {} as never;
    },
    async get(key: string, options: unknown) {
      calls.push({ op: "get", key, options });
      const data = files.get(key);
      if (!data) return null;
      return { statusCode: 200, stream: new Blob([new Uint8Array(data)]).stream(), headers: new Headers(), blob: {} } as never;
    },
    async del(key: string | string[]) {
      calls.push({ op: "del", key: String(key) });
      files.delete(String(key));
    },
  } as unknown as VercelBlobClient;
  return { client, files, calls };
}

describe("Vercel Blob storage (lot 25)", () => {
  it("writes private files under the key itself, and reads them back whole", async () => {
    const service = fakeBlobService();
    const storage = createVercelBlobStorage(service.client);
    expect(storage.driver).toBe("vercel-blob");

    await storage.put("documents/2026/recu-1.pdf", Buffer.from("%PDF-fictitious"));
    const put = service.calls.find((call) => call.op === "put");
    expect(put).toMatchObject({ key: "documents/2026/recu-1.pdf", options: { access: "private", addRandomSuffix: false, allowOverwrite: false } });

    expect((await storage.get("documents/2026/recu-1.pdf"))?.toString()).toBe("%PDF-fictitious");
    expect(service.calls.find((call) => call.op === "get")?.options).toMatchObject({ access: "private", useCache: false });
  });

  it("answers null for a missing file and deletes on request", async () => {
    const service = fakeBlobService();
    const storage = createVercelBlobStorage(service.client);
    expect(await storage.get("absent/file.jpg")).toBeNull();
    await storage.put("photos/a.jpg", Buffer.from("x"));
    await storage.delete("photos/a.jpg");
    expect(await storage.get("photos/a.jpg")).toBeNull();
  });

  it("never overwrites a stored file", async () => {
    const service = fakeBlobService();
    const storage = createVercelBlobStorage(service.client);
    await storage.put("photos/a.jpg", Buffer.from("first"));
    await expect(storage.put("photos/a.jpg", Buffer.from("second"))).rejects.toBeInstanceOf(ConflictError);
    expect(service.files.get("photos/a.jpg")?.toString()).toBe("first");
  });

  it.each(["../secret", "Photos/A.jpg", "a//b", ""])("refuses the unsafe key %j before calling the service", async (key) => {
    const service = fakeBlobService();
    const storage = createVercelBlobStorage(service.client);
    await expect(storage.put(key, Buffer.from("x"))).rejects.toBeInstanceOf(ValidationError);
    await expect(storage.get(key)).rejects.toBeInstanceOf(ValidationError);
    expect(service.calls).toEqual([]);
  });
});
