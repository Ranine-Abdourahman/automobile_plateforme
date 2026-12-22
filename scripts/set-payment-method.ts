/**
 * Records a payment method from the server (decision BD-03: the mobile money
 * at launch). The labels and the instructions (merchant number, steps) are
 * given by the operator; the code invents none.
 *
 *   pnpm payments:method <code> "<label fr>" "<label en>" [--label-zh "…"] [--instructions-fr "…"] [--instructions-en "…"] [--instructions-zh "…"] [--inactive]
 *   pnpm payments:method --show
 */
export {};

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

async function main(): Promise<number> {
  const { getDb } = await import("../src/core/db/client");
  const { listActivePaymentMethods, setPaymentMethod } = await import("../src/modules/sales");
  try {
    const args = process.argv.slice(2);
    if (args[0] === "--show") {
      console.log(JSON.stringify(await listActivePaymentMethods(), null, 2));
      return 0;
    }
    const [code, labelFr, labelEn] = args;
    if (!code || !labelFr || !labelEn || code.startsWith("--")) {
      console.error('Usage : pnpm payments:method <code> "<libellé fr>" "<libellé en>" [--label-zh "…"] [--instructions-fr "…"] [--instructions-en "…"] [--instructions-zh "…"] [--inactive]');
      return 1;
    }
    const fr = option(args, "--instructions-fr");
    const en = option(args, "--instructions-en");
    const zh = option(args, "--instructions-zh");
    const labelZh = option(args, "--label-zh");
    const instructions = fr || en || zh ? { ...(fr ? { fr } : {}), ...(en ? { en } : {}), ...(zh ? { zh } : {}) } : null;
    await setPaymentMethod({ code, labels: { fr: labelFr, en: labelEn, ...(labelZh ? { zh: labelZh } : {}) }, instructions, isActive: !args.includes("--inactive") });
    console.log(`Moyen de paiement enregistré : ${code}${instructions ? " (avec instructions)" : " (sans instructions : notre équipe les communique au client)"}`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 1;
  } finally {
    await getDb().$disconnect();
  }
}

main().then((code) => process.exit(code));
