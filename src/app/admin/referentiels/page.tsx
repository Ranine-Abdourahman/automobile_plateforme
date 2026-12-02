import type { Metadata } from "next";
import { requireAdministrator } from "@/app/_auth/session";
import { fill, getI18n, pickLabel } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { Badge } from "@/app/_ui/vehicle-card";
import { getReferentialForAdministration } from "@/modules/catalog";
import { setCategoryOpenAction, setFieldActiveAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.referentials.title };
}

/**
 * The catalogue referential (lot 10): categories and the fields of their
 * forms. Closing or retiring never deletes: vehicles and their values stay.
 */
export default async function ReferentialsPage() {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.referentials;
  const categories = await getReferentialForAdministration(principal);

  return (
    <AccountShell space="admin" active="referentials" title={words.title} lead={words.lead}>
      <div className="grid gap-6 xl:grid-cols-2">
        {categories.map((category) => (
          <section key={category.id} aria-labelledby={`cat-${category.code}`} className="card flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 id={`cat-${category.code}`} className="text-lg font-bold">
                  {pickLabel(category.labels, locale, category.code)}
                </h2>
                <p className="text-sm text-ink-soft">
                  {words.identifier[category.identifierType]} · {fill(words.vehicles, { count: category._count.vehicles })}
                </p>
              </div>
              <Badge tone={category.isActive ? "blue" : "neutral"}>{category.isActive ? words.open : words.closed}</Badge>
            </div>
            <ul className="flex flex-col divide-y divide-line text-sm">
              {category.attributes.map((link) => (
                <li key={link.definition.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex flex-col">
                    <span className={`font-semibold ${link.isActive ? "" : "line-through"}`}>
                      {pickLabel(link.definition.labels, locale, link.definition.code)}
                      {link.definition.unit ? ` (${link.definition.unit})` : ""}
                    </span>
                    <span className="text-xs text-ink-soft">
                      {words.types[link.definition.dataType]} · {link.isRequired ? words.required : words.optional} ·{" "}
                      {link.isActive ? words.fieldActive : words.fieldRetired}
                    </span>
                  </span>
                  <form action={setFieldActiveAction.bind(null, category.id, link.definition.id, !link.isActive)}>
                    <button type="submit" className="btn btn-secondary min-h-9 px-3 py-1 text-xs">
                      {link.isActive ? words.retire : words.restore}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
            <form action={setCategoryOpenAction.bind(null, category.id, !category.isActive)}>
              <button type="submit" className="btn btn-secondary">
                {category.isActive ? words.close : words.reopen}
              </button>
            </form>
          </section>
        ))}
      </div>
    </AccountShell>
  );
}
