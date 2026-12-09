import { getPrincipal } from "@/app/_auth/session";
import { toErrorResponse } from "@/core/errors/error-mapping";
import { countUnreadNotifications } from "@/modules/notifications";

/**
 * The unread counter of the signed-in account (lot 21), read by the bell of
 * every open tab. Only the reader's own count; never stored by any cache.
 */
export async function GET(): Promise<Response> {
  try {
    const count = await countUnreadNotifications(await getPrincipal());
    return Response.json({ count }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  }
}
