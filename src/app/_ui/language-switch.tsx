import { setLocaleAction } from "@/app/_i18n/actions";
import { LOCALES, getI18n } from "@/app/_i18n/locale";

/** One button per language: FR, EN, 中文. The current language is said, not only coloured. */
export async function LanguageSwitch({ onDark = false }: { onDark?: boolean }) {
  const { locale, t } = await getI18n();
  const idle = onDark ? "text-surface/80 hover:text-surface" : "text-ink-soft hover:text-brand-navy";
  const current = onDark ? "bg-surface text-brand-navy" : "bg-brand-navy text-surface";

  return (
    <form action={setLocaleAction} aria-label={t.common.language} className="flex items-center gap-0.5 rounded-full border border-line p-0.5">
      {LOCALES.map((code) => (
        <button
          key={code}
          type="submit"
          name="locale"
          value={code}
          lang={code}
          aria-pressed={code === locale}
          title={t.common.languageNames[code]}
          className={`min-h-8 min-w-9 rounded-full px-2 text-xs font-bold uppercase ${code === locale ? current : idle}`}
        >
          {code === "zh" ? "中文" : code}
          <span className="sr-only"> — {t.common.languageNames[code]}</span>
        </button>
      ))}
    </form>
  );
}
