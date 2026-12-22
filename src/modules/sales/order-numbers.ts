import type { DbTransaction } from "@/core/db/transaction";
import { formatOrderNumber } from "@/core/references/order-number";

/**
 * Takes the next order number, inside the transaction that creates the order.
 * The row stays locked until that transaction ends, so two orders placed at
 * the same moment follow each other, and one that fails leaves no gap.
 */
export async function nextOrderNumber(tx: DbTransaction, vehicle: { countryCode: string | null; brand: string | null }): Promise<string> {
  const [counter] = await tx.$queryRaw<{ last_number: number }[]>`
    INSERT INTO order_number_counters (id, last_number) VALUES ('orders', 1)
    ON CONFLICT (id) DO UPDATE SET last_number = order_number_counters.last_number + 1
    RETURNING last_number`;
  if (!counter) throw new Error("The order counter returned no number.");
  return formatOrderNumber({ countryCode: vehicle.countryCode, number: counter.last_number, brand: vehicle.brand });
}
