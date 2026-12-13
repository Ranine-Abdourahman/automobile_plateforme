import type { NextRequest } from "next/server";
import { getPrincipal } from "@/app/_auth/session";
import { getLocale } from "@/app/_i18n/locale";
import { toErrorResponse } from "@/core/errors/error-mapping";
import { exportAuditEntries } from "@/modules/operations";
import { readJournalParams } from "../params";

/** The audit log of a period as an Excel file (lot 23); the module checks the administrator. */
export async function GET(request: NextRequest): Promise<Response> {
  try {
    const principal = await getPrincipal();
    const { period, filters } = readJournalParams(request.nextUrl.searchParams);
    const file = await exportAuditEntries(principal, period, filters, await getLocale());
    return new Response(new Uint8Array(file.data), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Length": String(file.data.length),
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  }
}
