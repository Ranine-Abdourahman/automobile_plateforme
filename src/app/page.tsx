import { brand } from "@/core/config/brand";

export default function HomePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-muted px-6 text-center">
      <h1 className="text-3xl font-semibold">{brand.name}</h1>
      <p className="max-w-prose text-base">
        Le site est en cours de construction. Le catalogue et les espaces client, vendeur et administration ne sont pas
        encore ouverts.
      </p>
    </main>
  );
}
