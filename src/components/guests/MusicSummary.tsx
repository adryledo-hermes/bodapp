"use client";

/**
 * Music at a glance, in the Guests panel: how many guests picked each genre
 * the couple offers, what they asked for outside that list, and which songs
 * were requested. Read-only on purpose — it answers "what do people want to
 * dance to", so the numbers and the names live together.
 */
import { useMemo } from "react";
import { tallyMusic } from "@/lib/music";
import { translate, type Locale } from "@/lib/i18n";
import type { GuestCardData } from "@/lib/guest-view";

export default function MusicSummary({
  guests,
  genres,
  locale,
}: {
  guests: GuestCardData[];
  genres: string[];
  locale: Locale;
}) {
  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);

  const tally = useMemo(
    () =>
      tallyMusic(
        guests.map((g) => ({
          fullName: g.fullName,
          musicPrefs: g.musicPrefs,
          favoriteSong: g.favoriteSong,
        })),
        genres
      ),
    [guests, genres]
  );

  const max = Math.max(1, ...tally.genres.map((g) => g.count));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{t("guest.musicTitle")}</h2>
        <span className="text-xs text-slate-500">
          {t("guest.musicHint", { count: tally.songs.length })}
        </span>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {/* Genres */}
        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {t("guest.musicGenresTitle")}
          </p>
          <ul className="space-y-1.5">
            {tally.genres.map((g) => (
              <li key={g.name} title={g.guests.join(", ")}>
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="truncate text-slate-700">{g.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-slate-900">
                    {g.count}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-500"
                    style={{ width: `${Math.round((g.count / max) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>

          {tally.other.length > 0 && (
            <div className="mt-3 border-t border-slate-100 pt-2">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {t("guest.musicOtherTitle")}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {tally.other.map((g) => (
                  <span
                    key={g.name}
                    title={g.guests.join(", ")}
                    className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600"
                  >
                    {g.name} <span className="font-semibold text-slate-900">{g.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <p className="mt-2 text-[11px] text-slate-500">
            {t("guest.musicNoGenre", { count: tally.withoutGenre })}
          </p>
        </div>

        {/* Songs */}
        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {t("guest.musicSongsTitle")}
          </p>
          {tally.songs.length === 0 ? (
            <p className="text-xs italic text-slate-400">{t("guest.musicNoSongs")}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {tally.songs.map((s) => (
                <li
                  key={s.name}
                  className="flex items-baseline justify-between gap-3 py-1.5 text-xs"
                  title={s.guests.join(", ")}
                >
                  <span className="min-w-0">
                    <span className="mr-1 text-slate-400">♪</span>
                    <span className="text-slate-700">{s.name}</span>
                    <span className="ml-1 text-[10px] text-slate-400">
                      {s.guests.join(", ")}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-slate-900">
                    {s.count}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-slate-500">
            {t("guest.musicNoSong", { count: tally.withoutSong })}
          </p>
        </div>
      </div>
    </section>
  );
}
