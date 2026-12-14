"use client";

import { useMemo, useState } from "react";
import {
  filterGuests,
  type AccommodationFilter,
  type GuestCardData,
  type RsvpStatus,
} from "@/lib/guest-view";
import { ALLERGY_OPTIONS } from "@/lib/guests";
import { countAccommodationNeeds } from "@/lib/rsvp";
import GuestCard from "./GuestCard";
import GuestForm from "./GuestForm";
import MusicSummary from "./MusicSummary";
import GuestEditForm from "./GuestEditForm";
import { translate, type Locale } from "@/lib/i18n";

const inputClassName =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none";

/** Sentinel value for the allergy dropdown's custom free-text entry. */
const ALLERGY_CUSTOM = "__custom__";
/** Dropdown entries that filter by "has none" / "has at least one". */
const ALLERGY_NONE = "__none__";
const ALLERGY_ANY = "__any__";

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | string;
  tone?: "slate" | "emerald" | "amber" | "rose";
}) {
  const tones = {
    slate: "text-slate-900",
    emerald: "text-emerald-600",
    amber: "text-amber-600",
    rose: "text-rose-600",
  } as const;
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p className={`text-xl font-bold ${tones[tone ?? "slate"]}`}>{value}</p>
    </div>
  );
}

export default function GuestBoard({
  guests,
  locale,
  initialAccommodation = "",
  musicGenres,
}: {
  guests: GuestCardData[];
  locale: Locale;
  /** Pre-selected accommodation filter, e.g. from the dashboard's link. */
  initialAccommodation?: AccommodationFilter;
  /** The couple's own genre list (Wedding.musicGenres, defaults applied). */
  musicGenres: string[];
}) {
  const [search, setSearch] = useState("");
  const [rsvpStatus, setRsvpStatus] = useState<RsvpStatus | "">("");
  // allergySel tracks the selected option ("" = all, a known allergy, or the
  // custom sentinel); allergyCustom holds the free text when "Custom…" is active.
  const [allergySel, setAllergySel] = useState("");
  const [allergyCustom, setAllergyCustom] = useState("");
  const [accommodation, setAccommodation] =
    useState<AccommodationFilter>(initialAccommodation);
  const [editing, setEditing] = useState<GuestCardData | null>(null);

  const t = (key: string) => translate(locale, key);

  // The effective allergy filter: a status filter for the two "none"/"any"
  // entries, the free text for the custom entry, otherwise a specific allergen.
  const allergyStatus =
    allergySel === ALLERGY_NONE ? "none" : allergySel === ALLERGY_ANY ? "any" : "";
  const allergy =
    allergySel === ALLERGY_CUSTOM
      ? allergyCustom
      : allergyStatus
        ? ""
        : allergySel;

  const filtered = useMemo(
    () =>
      filterGuests(guests, {
        search,
        rsvpStatus,
        allergy,
        allergyStatus,
        accommodation,
      }),
    [guests, search, rsvpStatus, allergy, allergyStatus, accommodation]
  );

  const stays = useMemo(
    () =>
      countAccommodationNeeds(
        guests.map((g) => ({
          rsvpStatus: g.rsvpStatus,
          needsAccommodation: g.needsAccommodation ?? null,
        }))
      ),
    [guests]
  );
  const people = stays.yes + stays.yesWithPlusOne;

  const statusCounts = useMemo(() => {
    const counts = { pending: 0, confirmed: 0, declined: 0 };
    for (const g of guests) {
      if (g.rsvpStatus === "confirmed") counts.confirmed += 1;
      else if (g.rsvpStatus === "declined") counts.declined += 1;
      else counts.pending += 1;
    }
    return counts;
  }, [guests]);

  const statusOptions: { value: RsvpStatus; key: string }[] = [
    { value: "pending", key: "guest.status.pending" },
    { value: "confirmed", key: "guest.status.confirmed" },
    { value: "declined", key: "guest.status.declined" },
  ];

  const accommodationOptions: { value: AccommodationFilter; key: string }[] = [
    { value: "", key: "guest.accommodationAll" },
    { value: "yes", key: "guest.accommodationYes" },
    { value: "no", key: "guest.accommodationNo" },
    { value: "unknown", key: "guest.accommodationUnknown" },
  ];

  /** Chips toggle: clicking the active one clears the filter. */
  const chip = (value: AccommodationFilter, label: string, count: number, tone: string) => {
    const active = accommodation === value;
    return (
      <button
        type="button"
        onClick={() => setAccommodation(active ? "" : value)}
        aria-pressed={active}
        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
          active
            ? "border-transparent bg-slate-900 text-white"
            : `${tone} hover:border-slate-400`
        }`}
      >
        <span className="font-bold">{count}</span> {label}
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* At-a-glance numbers. The accommodation chips are the filter: a count
          you can read is also a count you want to open. */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={t("guest.total")} value={guests.length} />
          <Stat label={t("guest.status.confirmed")} value={statusCounts.confirmed} tone="emerald" />
          <Stat label={t("guest.status.pending")} value={statusCounts.pending} tone="amber" />
          <Stat label={t("guest.status.declined")} value={statusCounts.declined} tone="rose" />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            {t("guest.accommodationTitle")}
          </span>
          {chip(
            "yes",
            `${t("guest.accommodationYes")} · ${people} ${t("guest.people")}`,
            stays.yes,
            "border-rose-200 text-rose-700"
          )}
          {chip("no", t("guest.accommodationNo"), stays.no, "border-slate-200 text-slate-600")}
          {chip(
            "unknown",
            t("guest.accommodationUnknown"),
            stays.unknown,
            "border-slate-200 text-slate-500"
          )}
        </div>
      </section>

      {/* Music: what the guests actually asked for, next to the numbers they
          came from — same panel, no separate report to hunt down. */}
      <MusicSummary guests={guests} genres={musicGenres} locale={locale} />

      {/* Add-guest form is always available, even with zero guests. */}
      <GuestForm locale={locale} genres={musicGenres} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input
          type="search"
          placeholder={t("guest.searchPlaceholder")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={inputClassName}
          aria-label={t("guest.searchAria")}
        />
        <select
          value={rsvpStatus}
          onChange={(e) => setRsvpStatus(e.target.value as RsvpStatus | "")}
          className={inputClassName}
          aria-label={t("guest.rsvpFilterAria")}
        >
          <option value="">{t("guest.allStatuses")}</option>
          {statusOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.key)}
            </option>
          ))}
        </select>
        <select
          value={accommodation}
          onChange={(e) => setAccommodation(e.target.value as AccommodationFilter)}
          className={inputClassName}
          aria-label={t("guest.accommodationFilterAria")}
        >
          {accommodationOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.key)}
            </option>
          ))}
        </select>
        <div>
          <select
            value={allergySel}
            onChange={(e) => setAllergySel(e.target.value)}
            className={inputClassName}
            aria-label={t("guest.allergyAria")}
          >
            <option value="">{t("guest.allAllergies")}</option>
            <option value={ALLERGY_NONE}>{t("guest.allergyNone")}</option>
            <option value={ALLERGY_ANY}>{t("guest.allergyAny")}</option>
            {ALLERGY_OPTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
            <option value={ALLERGY_CUSTOM}>{t("guest.allergyCustom")}</option>
          </select>
          {allergySel === ALLERGY_CUSTOM && (
            <input
              type="search"
              placeholder={t("guest.allergyPlaceholder")}
              value={allergyCustom}
              onChange={(e) => setAllergyCustom(e.target.value)}
              className={`mt-2 ${inputClassName}`}
              aria-label={t("guest.allergyCustom")}
              autoFocus
            />
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
          {t("guest.empty")}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((guest) => (
            <GuestCard
              key={guest.id}
              guest={guest}
              locale={locale}
              onEdit={setEditing}
            />
          ))}
        </div>
      )}

      {editing && (
        <GuestEditForm
          guest={editing}
          locale={locale}
          genres={musicGenres}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
