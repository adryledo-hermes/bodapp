import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, tenantWhere } from "@/lib/auth-guard";
import GuestBoard from "@/components/guests/GuestBoard";
import type { AccommodationFilter, GuestCardData } from "@/lib/guest-view";
import { getLocale } from "@/lib/locale-server";
import { plural, translate } from "@/lib/i18n";
import { musicGenresOf } from "@/lib/music";

export const dynamic = "force-dynamic";

/** Whitelist of accommodation filters accepted from the URL. */
function parseAccommodation(value: string | undefined): AccommodationFilter {
  return value === "yes" || value === "no" || value === "unknown" ? value : "";
}

export default async function GuestsPage({
  searchParams,
}: {
  searchParams: Promise<{ accommodation?: string }>;
}) {
  const auth = await requireSession();
  if (auth.error) redirect("/login");

  const locale = await getLocale();
  const { accommodation } = await searchParams;

  const [guests, wedding] = await Promise.all([
    prisma.guest.findMany({
      where: tenantWhere(auth.session),
      include: { table: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.wedding.findUnique({
      where: { id: auth.session.weddingId },
      select: { musicGenres: true },
    }),
  ]);
  // The couple's own genre list; the historical defaults when they never set one.
  const musicGenres = musicGenresOf(wedding);

  const cards: GuestCardData[] = guests.map((g) => ({
    id: g.id,
    fullName: g.fullName,
    alias: g.alias,
    relationshipContext: g.relationshipContext,
    phone: g.phone,
    isChild: g.isChild ?? false,
    allergies: g.allergies,
    musicPrefs: g.musicPrefs,
    favoriteSong: g.favoriteSong,
    paperInvitation: g.paperInvitation,
    plusOneAllowed: g.plusOneAllowed,
    plusOneName: g.plusOneName,
    rsvpStatus: g.rsvpStatus,
    needsAccommodation: g.needsAccommodation,
    notes: g.notes,
    photoUrl: g.photoUrl ?? null,
    table: g.table ? { id: g.table.id, label: g.table.name } : null,
  }));

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          {translate(locale, "p.guests.title")}
        </h1>
        <p className="text-sm text-slate-500">
          {translate(locale, "p.guests.subtitle", {
            count: cards.length,
            plural: plural(locale, "guest.count", cards.length),
          })}
        </p>
      </header>
      <GuestBoard
        guests={cards}
        locale={locale}
        initialAccommodation={parseAccommodation(accommodation)}
        musicGenres={musicGenres}
      />
    </main>
  );
}
