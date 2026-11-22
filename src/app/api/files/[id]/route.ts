import { getPrincipal } from "@/app/_auth/session";
import { getEnv } from "@/core/config/env";
import { NotFoundError } from "@/core/errors/app-error";
import { toErrorResponse } from "@/core/errors/error-mapping";
import { createObjectStorage } from "@/core/storage";
import { authorizeFileRead } from "@/modules/identity";

/** Types a browser may display in place. Anything else is downloaded, never rendered. */
const INLINE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

/**
 * Serves a stored file to whoever may read it. The right is decided by the
 * identity module from the rows that point to the file; a file of someone else
 * gets the same answer as a file that does not exist.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await context.params;
    const file = await authorizeFileRead(await getPrincipal(), id);

    const data = await createObjectStorage(getEnv()).get(file.storageKey);
    if (!data) throw new NotFoundError();

    const headers = new Headers({
      "Content-Type": file.contentType,
      "Content-Length": String(data.length),
      "Content-Disposition": INLINE_TYPES.has(file.contentType) ? "inline" : "attachment",
      // A private file is never kept by a shared cache; a public photo may be, briefly.
      "Cache-Control": file.isPublic ? "public, max-age=300" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    // An uploaded file must never run as a page of this site, whatever a browser makes of it.
    // PDFs are left out: a browser does not open its PDF viewer in a sandboxed document.
    if (file.contentType !== "application/pdf") headers.set("Content-Security-Policy", "sandbox");

    return new Response(new Uint8Array(data), { status: 200, headers });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  }
}
