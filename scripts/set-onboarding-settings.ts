/**
 * Records the security settings of the seller invitation and of its code
 * (decision CT-07), from the server. Until they are recorded, accepting an
 * application and inviting a seller is refused with a plain message.
 *
 *   pnpm settings:onboarding <link hours> <code minutes> <code attempts> <seconds between codes>
 *   pnpm settings:onboarding --show
 *
 * The values are the decision of the project owner: the code gives none.
 */
export {};

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

async function main(): Promise<number> {
  const { getDb } = await import("../src/core/db/client");
  const { ONBOARDING_SETTING_BOUNDS, readOnboardingSettings, setOnboardingSettings } = await import("../src/modules/admissions");

  try {
    const args = process.argv.slice(2);
    if (args[0] === "--show") {
      const current = await readOnboardingSettings();
      console.log(current ? JSON.stringify(current, null, 2) : "Paramètres CT-07 non fixés : l'invitation des vendeurs est désactivée.");
      return 0;
    }
    const numbers = args.map((value) => (/^\d+$/.test(value) ? Number(value) : Number.NaN));
    if (numbers.length !== 4 || numbers.some(Number.isNaN)) {
      const b = ONBOARDING_SETTING_BOUNDS;
      console.error(
        [
          "Usage : pnpm settings:onboarding <heures du lien> <minutes du code> <essais par code> <secondes entre deux codes>",
          `Bornes : lien ${b.invitationHours.join("-")} h ; code ${b.codeMinutes.join("-")} min ; essais ${b.codeMaxAttempts.join("-")} ; ` +
            `délai ${b.codeResendSeconds.join("-")} s.`,
        ].join("\n"),
      );
      return 1;
    }
    const [invitationHours, codeMinutes, codeMaxAttempts, codeResendSeconds] = numbers as [number, number, number, number];
    await setOnboardingSettings({ invitationHours, codeMinutes, codeMaxAttempts, codeResendSeconds }, null);
    console.log("Paramètres CT-07 enregistrés :", JSON.stringify({ invitationHours, codeMinutes, codeMaxAttempts, codeResendSeconds }));
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 1;
  } finally {
    await getDb().$disconnect();
  }
}

main().then((code) => process.exit(code));
