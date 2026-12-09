import type { NextRequest } from "next/server";
import { exportReport } from "@/app/_commerce/report-export";

/** The export of the report shown on /vendeur/rapports, as Excel or PDF. */
export function GET(request: NextRequest): Promise<Response> {
  return exportReport(request, "seller");
}
