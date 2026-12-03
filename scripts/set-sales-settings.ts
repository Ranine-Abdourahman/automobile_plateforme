/**
 * Records how long an order holds its vehicle while it waits for its payment
 * (decision BD-05), from the server. Until it is recorded, no quote can be
 * accepted.
 *
 *   pnpm settings:sales <hours>
 *   pnpm settings:sales --show
 *
 * The value is the decision of the project owner (72 hours on 2 December
 * 2026): the code gives none.
 */
export {};

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

async function main(): Promise<number> {
  const { getDb } = await import("../src/core/db/client");
  const { ORDER_HOLD_BOUNDS, readOrderHoldHours, setOrderHoldHours } = await import("../src/modules/sales");

  try {
    const args = process.argv.slice(2);
    if (args[0] === "--show") {
      const hours = await readOrderHoldHours();
      console.log(hours === null ? "Durée BD-05 non fixée : aucun devis ne peut être accepté." : `Blocage d'un véhicule par une commande : ${hours} h`);
      return 0;
    }
    if (args.length !== 1 || !/^\d+$/.test(args[0] ?? "")) {
      console.error(`Usage : pnpm settings:sales <heures>\nBornes : ${ORDER_HOLD_BOUNDS.join("-")} h.`);
      return 1;
    }
    const hours = Number(args[0]);
    await setOrderHoldHours(hours, null);
    console.log(`Durée BD-05 enregistrée : ${hours} h`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 1;
  } finally {
    await getDb().$disconnect();
  }
}

main().then((code) => process.exit(code));
