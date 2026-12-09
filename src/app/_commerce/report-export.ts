import type { NextRequest } from "next/server";
import { getPrincipal } from "@/app/_auth/session";
import { getLocale } from "@/app/_i18n/locale";
import { NotFoundError } from "@/core/errors/app-error";
import { toErrorResponse } from "@/core/errors/error-mapping";
import { XLSX_CONTENT_TYPE } from "@/core/export/xlsx";
import { exportReportPdf, exportReportXlsx, getReport, parsePeriod, parseReportFilters, reportFileName } from "@/modules/reports";
import { readReportParams } from "./report-params";

/**
 * The export of a report (lot 22, RAP-06), for the route of the team and the
 * route of a seller. The rights are checked by the reports module, from the
 * session: a seller gets their own company whatever `vendeur` says, and a
 * customer or a visitor gets the answer of a page that does not exist.
 */
export async function exportReport(request: NextRequest, space: "admin" | "seller"): Promise<Response> {
  try {
    const principal = await getPrincipal();
    if (principal.kind !== space) throw new NotFoundError();
    const params = request.nextUrl.searchParams;
    const format = params.get("format");
    if (format !== "xlsx" && format !== "pdf") throw new NotFoundError();
    const read = readReportParams(params);
    const period = parsePeriod(read.period);
    const report = await getReport(principal, period, await parseReportFilters(principal, read.filters));
    const locale = await getLocale();
    const data = format === "xlsx" ? exportReportXlsx(report, locale) : await exportReportPdf(report, locale);
    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        "Content-Type": format === "xlsx" ? XLSX_CONTENT_TYPE : "application/pdf",
        "Content-Length": String(data.length),
        "Content-Disposition": `attachment; filename="${reportFileName(report, format)}"`,
        // Figures of one account: never kept by a shared cache.
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  }
}
