"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { GuestCardData, RsvpStatus } from "@/lib/guest-view";
import { translate, type Locale } from "@/lib/i18n";

const rsvpStyles: Record<string, { key: string; className: string }> = {
  pending: { key: "guest.status.pending", className: "bg-slate-200 text-slate-700" },
  confirmed: { key: "guest.status.confirmed", className: "bg-green-100 text-green-800" },
  declined: { key: "guest.status.declined", className: "bg-red-100 text-red-800" },
};

function rsvpChip(status: string, locale: Locale) {
  const cfg = rsvpStyles[status] ?? rsvpStyles.pending;
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cfg.className}`}
    >
      {translate(locale, cfg.key)}
    </span>
  );
}

export default function GuestCard({
  guest,
  locale,
  onEdit,
}: {
  guest: GuestCardData;
  locale: Locale;
  onEdit?: (guest: GuestCardData) => void;
}) {
  const router = useRouter();
  const [flipped, setFlipped] = useState(false);
  const [status, setStatus] = useState<RsvpStatus>(
    (["pending", "confirmed", "declined"].includes(guest.rsvpStatus)
      ? guest.rsvpStatus
      : "pending") as RsvpStatus
  );
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    if (["pending", "confirmed", "declined"].includes(guest.rsvpStatus)) {
      setStatus(guest.rsvpStatus as RsvpStatus);
    }
  }, [guest.rsvpStatus]);

  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);

  /** The couple can override the guest's attendance answer from the card. */
  async function changeAttendance(next: RsvpStatus) {
    if (busy || next === status) return;
    const previous = status;
    setStatus(next);
    setBusy(true);
    setActionError("");
    try {
      const res = await fetch(`/api/guests/${guest.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rsvpStatus: next }),
      });
      if (!res.ok) {
        setStatus(previous);
        setActionError(t("guest.errSave"));
        return;
      }
      router.refresh();
    } catch {
      setStatus(previous);
      setActionError(t("guest.errNetwork"));
    } finally {
      setBusy(false);
    }
  }

  /** Remove the guest from the wedding, after an explicit confirmation. */
  async function removeGuest() {
    if (busy) return;
    if (!window.confirm(t("guest.confirmRemove", { name: guest.fullName }))) return;
    setBusy(true);
    setActionError("");
    try {
      const res = await fetch(`/api/guests/${guest.id}`, { method: "DELETE" });
      if (!res.ok) {
        setActionError(t("guest.errSave"));
        return;
      }
      router.refresh();
    } catch {
      setActionError(t("guest.errNetwork"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="group relative block w-full text-left [perspective:1200px]">
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        aria-label={`${guest.fullName}${flipped ? t("guest.tapBack") : t("guest.tapMore")}`}
        className="block w-full text-left focus:outline-none"
      >
        <div
          className={`relative aspect-[3/4] w-full transition-transform duration-500 [transform-style:preserve-3d] ${
            flipped ? "[transform:rotateY(180deg)]" : ""
          }`}
        >
          {/* FRONT */}
          <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm [backface-visibility:hidden]">
            {guest.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={guest.photoUrl}
                alt={guest.fullName}
                className="mb-2 h-16 w-16 rounded-full object-cover ring-2 ring-indigo-100"
              />
            ) : (
              <p className="mb-2 text-3xl">🎴</p>
            )}
            <h3 className="max-w-full text-center text-base font-bold break-words text-slate-900 sm:text-lg">
              {guest.fullName}
              {guest.isChild && (
                <span className="ml-1.5 inline-block rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 align-middle">
                  {t("guest.childBadge")}
                </span>
              )}
            </h3>
            {guest.alias && (
              <p className="mt-0.5 text-sm text-slate-500">
                <span className="text-slate-400">&ldquo;</span>
                {guest.alias}
                <span className="text-slate-400">&rdquo;</span>
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              {rsvpChip(guest.rsvpStatus, locale)}
              {guest.needsAccommodation === true && (
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                  🛏 {t("guest.accommodationBadge")}
                </span>
              )}
            </div>

            {guest.allergies.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                {guest.allergies.map((a, i) => (
                  <span
                    key={i}
                    title={a}
                    className="rounded-full bg-rose-50 px-2 py-0.5 text-xs text-rose-700"
                  >
                    🚫 {a}
                  </span>
                ))}
              </div>
            )}

            {guest.musicPrefs.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                {guest.musicPrefs.map((m, i) => (
                  <span key={i} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs">
                    🎵 {m}
                  </span>
                ))}
              </div>
            )}

            {guest.favoriteSong && (
              <p className="mt-1.5 text-xs text-indigo-600">
                ♫ {guest.favoriteSong}
              </p>
            )}

            <p className="absolute bottom-3 text-[11px] text-slate-400">
              {t("guest.flipHint")}
            </p>
          </div>

          {/* BACK */}
          <div className="absolute inset-0 flex flex-col rounded-2xl border border-indigo-200 bg-indigo-50 p-4 shadow-sm [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <h3 className="text-center text-sm font-semibold text-slate-900">
              {guest.fullName}
            </h3>

            <div className="mt-3 space-y-1.5 text-xs text-slate-700">
              {guest.relationshipContext && (
                <p>🗣 {guest.relationshipContext}</p>
              )}
              <p>📞 {guest.phone}</p>
              {guest.plusOneAllowed ? (
                <p className="text-green-700">
                  ➕ {t("guest.plusOne")} {guest.plusOneName || t("guest.plusOneYes")}
                </p>
              ) : (
                <p className="text-slate-500">{t("guest.noPlusOne")}</p>
              )}
              {guest.notes && (
                <p className="line-clamp-3 italic text-slate-500">
                  <span className="text-slate-400">&ldquo;</span>
                  {guest.notes}
                  <span className="text-slate-400">&rdquo;</span>
                </p>
              )}
            </div>

            <p className="mt-auto text-center text-[11px] text-indigo-400">
              {t("guest.back")}
            </p>
          </div>
        </div>
      </button>

      {onEdit && (
        <button
          type="button"
          onClick={() => onEdit(guest)}
          className="tap-min absolute -top-2 -right-2 z-10 rounded-full bg-slate-900 px-3 py-1 text-xs font-medium text-white shadow hover:bg-slate-700"
        >
          ✏ {t("guest.edit")}
        </button>
      )}

      {/* Couple actions: attendance override + removal (after confirmation). */}
      <div className="mt-2 flex items-center gap-2">
        <label className="sr-only" htmlFor={`attendance-${guest.id}`}>
          {t("guest.attendanceLabel")}
        </label>
        <select
          id={`attendance-${guest.id}`}
          value={status}
          disabled={busy}
          onChange={(event) =>
            void changeAttendance(event.target.value as RsvpStatus)
          }
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-indigo-400 focus:outline-none disabled:opacity-50"
        >
          <option value="pending">{t("guest.status.pending")}</option>
          <option value="confirmed">{t("guest.status.confirmed")}</option>
          <option value="declined">{t("guest.status.declined")}</option>
        </select>
        <button
          type="button"
          onClick={() => void removeGuest()}
          disabled={busy}
          className="tap-min shrink-0 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
        >
          🗑 {t("guest.removeGuest")}
        </button>
      </div>
      {actionError && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {actionError}
        </p>
      )}
    </div>
  );
}