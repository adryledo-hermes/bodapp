"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { normalizeInvitationContent, type InvitationContent } from "@/lib/invitation-inline";
import { isSectionVisible } from "@/lib/invitation";
import { translate, type Locale } from "@/lib/i18n";
import { buildInvitationUrl } from "@/lib/qr";
import { ensureInternational } from "@/lib/phone-prefix";

export interface InvitationDetailBase {
  id: string;
  title: string;
  content?: unknown;
  guests: Array<{ id: string; fullName: string; phone: string | null; plusOneAllowed: boolean; plusOneName: string | null }>;
}

const inputClassName =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none";

export default function InvitationDetail({
  invitation,
  venue,
  slug,
  baseUrl,
  locale,
  templateSections = [],
  templateTextDiffers = false,
  templateMapUrl = "",
  bankAccount = "",
  onClose,
  onSaved,
}: {
  invitation: InvitationDetailBase;
  venue: string;
  slug: string;
  baseUrl: string;
  locale: Locale;
  /** Template-level section whitelist (empty = legacy → everything visible). */
  templateSections?: string[];
  /** Map embed from the linked template — the invitation renders it too. */
  templateMapUrl?: string;
  /** Couple's IBAN, shown when the "bank" section is visible. */
  bankAccount?: string;
  /** True when this invitation's custom text differs from its template. */
  templateTextDiffers?: boolean;
  onClose: () => void;
  onSaved?: (updated: { id: string; content?: unknown; guests?: InvitationDetailBase["guests"] }) => void;
}) {
  const router = useRouter();
  const initial = normalizeInvitationContent(invitation.content);
  const [content, setContent] = useState<InvitationContent>(initial);
  const [guestList, setGuestList] = useState(invitation.guests);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [differs, setDiffers] = useState(templateTextDiffers);

  useEffect(() => {
    setContent(normalizeInvitationContent(invitation.content));
    setGuestList(invitation.guests);
  }, [invitation.id, invitation.content, invitation.guests]);

  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);
  const qrUrl = `/api/invitation/${invitation.id}/qr`;

  /** Days/hours/minutes until the event, for the preview's countdown block. */
  function countdownUntil(date: string, time: string) {
    if (!date) return null;
    const when = new Date(`${date}T${time || "00:00"}`);
    if (Number.isNaN(when.getTime())) return null;
    const minutes = Math.floor((when.getTime() - Date.now()) / 60000);
    if (minutes <= 0) return null;
    return {
      days: Math.floor(minutes / 1440),
      hours: Math.floor((minutes % 1440) / 60),
      minutes: minutes % 60,
    };
  }
  const countdown = countdownUntil(content.date, content.time);

  /** Adopt the linked template's text: clears this invitation's overrides. */
  async function useTemplateText() {
    setError("");
    try {
      const res = await fetch(`/api/invitations/${invitation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useTemplateText: true }),
      });
      if (!res.ok) {
        setError(t("invman.templateError"));
        return;
      }
      const data = await res.json();
      setContent(normalizeInvitationContent(data.invitation?.content));
      setDiffers(false);
      onSaved?.({ id: invitation.id, content: data.invitation?.content });
      router.refresh();
    } catch {
      setError(t("invman.templateError"));
    }
  }

  /** Build a wa.me deep link prefilling the message with the invitation link. */
  function whatsappShareLink(): string | null {
    const firstWithPhone = invitation.guests.find(
      (g) => g.phone && g.phone.trim().length > 0
    );
    if (!firstWithPhone?.phone || !slug) return null;
    const url = buildInvitationUrl({
      baseUrl,
      slug,
      invitationId: invitation.id,
    });
    const text = t("invman.whatsappMessage", { url });
    const e164 = ensureInternational(firstWithPhone.phone);
    if (!e164) return null;
    // wa.me expects just the digits (no leading "+").
    return `https://wa.me/${encodeURIComponent(e164.replace(/^\+/, ""))}?text=${encodeURIComponent(text)}`;
  }

  function set<K extends keyof InvitationContent>(key: K, value: InvitationContent[K]) {
    setContent((c) => ({ ...c, [key]: value }));
  }

  function updatePlusOne(guestId: string, name: string) {
    setGuestList((prev) =>
      prev.map((g) => (g.id === guestId ? { ...g, plusOneName: name || null } : g))
    );
  }

  async function uploadImage(file: File) {
    const form = new FormData();
    form.append("photo", file);
    const res = await fetch("/api/photos?purpose=invitation", { method: "POST", body: form });
    if (!res.ok) throw new Error("upload failed");
    const data = await res.json();
    const id = data.photo?.id;
    if (!id) throw new Error("no photo id");
    return `/api/photos/${id}/file`;
  }

  async function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const url = await uploadImage(file);
      set("imageUrl", url);
    } catch {
      setError(t("invman.errNetwork"));
    } finally {
      setUploading(false);
    }
  }

  async function handleSave() {
    if (loading) return;
    setError("");
    setSuccess("");
    setLoading(true);
    try {
      // Save invitation content (image, message, date, etc.)
      const res = await fetch(`/api/invitations/${invitation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(content),
      });
      if (!res.ok) {
        setError(t("invman.errSave"));
        setLoading(false);
        return;
      }

      // Save plusOneName for each guest that has plusOneAllowed
      const updatePromises = guestList
        .filter((g) => g.plusOneAllowed)
        .map((g) =>
          fetch(`/api/guests/${g.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ plusOneName: g.plusOneName || null }),
          })
        );
      await Promise.all(updatePromises);

      setSuccess(t("invman.saved"));
      onSaved?.({ id: invitation.id, content, guests: guestList });
      router.refresh();
    } catch {
      setError(t("invman.errNetwork"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">
            {invitation.title} — {t("invman.personalize")}
          </h2>
          <button type="button" onClick={onClose} className="tap-min rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">✕</button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
          {/* Left: editor */}
          <div className="space-y-4">
            {/* Image */}
            <div>
              <p className="mb-1 text-sm font-medium text-slate-700">{t("invman.image")}</p>
              <div className="flex items-center gap-3">
                {content.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={content.imageUrl} alt={t("invman.image")} className="h-16 w-24 rounded-lg object-cover" />
                )}
                <label className="tap-min inline-block cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                  {uploading ? t("guest.uploading") : content.imageUrl ? t("invman.changeImage") : t("invman.uploadImage")}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={handleImage} />
                </label>
                {content.imageUrl && (
                  <button type="button" onClick={() => set("imageUrl", null)} className="tap-min rounded-lg px-2 py-1 text-sm text-rose-600 hover:bg-rose-50">✕ {t("invman.removeImage")}</button>
                )}
              </div>
            </div>

            {/* Custom text vs template */}
            {differs && (
              <div
                role="status"
                className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
              >
                <span>{t("invman.textDiffers")}</span>
                <button
                  type="button"
                  onClick={useTemplateText}
                  className="rounded-md bg-amber-600 px-2 py-1 font-medium text-white hover:bg-amber-700"
                >
                  {t("invman.useTemplateText")}
                </button>
              </div>
            )}

            {/* Message */}
            <label className="block text-sm font-medium text-slate-700">{t("invman.message")}
              <textarea className={`mt-1 ${inputClassName}`} rows={3} value={content.message} onChange={(e) => set("message", e.target.value)} /></label>

            {/* Date, Time */}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">{t("inv.dateLabel")}
                <input type="date" className={`mt-1 ${inputClassName}`} value={content.date} onChange={(e) => set("date", e.target.value)} /></label>
              <label className="block text-sm font-medium text-slate-700">{t("inv.timeLabel")}
                <input type="time" className={`mt-1 ${inputClassName}`} value={content.time} onChange={(e) => set("time", e.target.value)} /></label>
            </div>

            {/* Dress code */}
            <label className="block text-sm font-medium text-slate-700">{t("inv.dressCodeLabel")}
              <input className={`mt-1 ${inputClassName}`} value={content.dressCode} onChange={(e) => set("dressCode", e.target.value)} /></label>

            {/* Schedule, Directions, Accommodation */}
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-sm font-medium text-slate-700">{t("tpl.scheduleLabel")}
                <textarea rows={3} className={`mt-1 ${inputClassName}`} value={content.schedule} onChange={(e) => set("schedule", e.target.value)} /></label>
              <label className="block text-sm font-medium text-slate-700">{t("tpl.directionsLabel")}
                <textarea rows={3} className={`mt-1 ${inputClassName}`} value={content.directions} onChange={(e) => set("directions", e.target.value)} /></label>
              <label className="block text-sm font-medium text-slate-700">{t("tpl.accommodationLabel")}
                <textarea rows={3} className={`mt-1 ${inputClassName}`} value={content.accommodation} onChange={(e) => set("accommodation", e.target.value)} /></label>
            </div>

            {/* Plus1 names per guest */}
            {guestList.filter((g) => g.plusOneAllowed).length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">{t("invman.plusOneTitle")}</p>
                <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                  {guestList.filter((g) => g.plusOneAllowed).map((g) => (
                    <label key={g.id} className="flex items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1 text-slate-600">{g.fullName}</span>
                      <input
                        value={g.plusOneName ?? ""}
                        onChange={(e) => updatePlusOne(g.id, e.target.value)}
                        placeholder={t("invman.plusOnePlaceholder")}
                        className={`flex-1 ${inputClassName}`}
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: live preview — the WHOLE invitation, scrolled inside a phone
              frame. Anything clamped here reads as a broken preview, so every
              section renders in full and the frame scrolls instead. */}
          <div className="flex flex-col gap-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-slate-400">{t("invman.preview")}</p>
            <div className="overflow-hidden rounded-[2rem] border border-[#D8D1C7] bg-[#FCFAF6] shadow-[0_12px_40px_rgba(93,79,63,0.10)]">
              <div className="max-h-[62vh] overflow-y-auto overscroll-contain">
                {content.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={content.imageUrl} alt={t("inv.invitation")} className="max-h-40 w-full object-cover" />
                )}

                <div className="px-5 py-6 text-center">
                  <p className="text-[10px] uppercase tracking-[0.36em] text-[#7A6A5A]">{t("inv.invitation")}</p>
                  <div className="mx-auto mt-3 h-px w-10 bg-[#7A6A5A]" />
                  <h3 className="inv-serif mt-3 text-2xl font-normal italic tracking-wide text-[#403B36]">
                    {[content.titleA, content.titleB].filter(Boolean).join(" & ") || invitation.title}
                  </h3>
                  {guestList.length > 0 && (
                    <p className="mt-3 text-[10px] uppercase tracking-[0.18em] text-[#8B8176]">
                      {t("inv.forLabel")} {guestList.map((g) => g.fullName).join(", ")}
                    </p>
                  )}
                </div>

                <div className="space-y-5 px-5 pb-6">
                  {isSectionVisible(templateSections, "message") && content.message && (
                    <p className="whitespace-pre-line break-words text-center text-sm italic leading-6 text-[#5D554D]">
                      {content.message}
                    </p>
                  )}

                  {isSectionVisible(templateSections, "countdown") && countdown && (
                    <div className="border-y border-[#D8D1C7] py-4 text-center">
                      <p className="text-[9px] uppercase tracking-[0.28em] text-[#8B8176]">{t("inv.countdown")}</p>
                      <div className="mt-2 flex justify-center gap-5 text-[#7A6A5A]">
                        {[
                          [countdown.days, t("inv.days")],
                          [countdown.hours, t("inv.hours")],
                          [countdown.minutes, t("inv.minutes")],
                        ].map(([value, label]) => (
                          <div key={String(label)}>
                            <strong className="inv-serif block text-xl font-normal">{value}</strong>
                            <span className="text-[9px] uppercase tracking-wider">{label}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(isSectionVisible(templateSections, "details") || isSectionVisible(templateSections, "dressCode")) && (
                    <div className="grid gap-2 rounded-2xl bg-[#F3EFE8] p-4 text-center text-[11px] text-[#5D554D]">
                      {isSectionVisible(templateSections, "details") && content.date && (
                        <div><span className="font-semibold text-[#7A6A5A]">{t("inv.dateLabel")}: </span>{content.date}</div>
                      )}
                      {isSectionVisible(templateSections, "details") && content.time && (
                        <div><span className="font-semibold text-[#7A6A5A]">{t("inv.timeLabel")}: </span>{content.time}</div>
                      )}
                      {isSectionVisible(templateSections, "details") && venue && (
                        <div><span className="font-semibold text-[#7A6A5A]">{t("inv.venueLabel")}: </span>{venue}</div>
                      )}
                      {isSectionVisible(templateSections, "dressCode") && content.dressCode && (
                        <div><span className="font-semibold text-[#7A6A5A]">{t("inv.dressCodeLabel")}: </span>{content.dressCode}</div>
                      )}
                    </div>
                  )}

                  {isSectionVisible(templateSections, "schedule") && content.schedule && (
                    <div className="border-t border-[#D8D1C7] pt-4 text-center">
                      <p className="inv-serif text-sm italic text-[#403B36]">{t("inv.scheduleTitle")}</p>
                      <p className="mt-1 whitespace-pre-line break-words text-[11px] leading-5 text-[#5D554D]">{content.schedule}</p>
                    </div>
                  )}

                  {isSectionVisible(templateSections, "directions") && (content.directions || templateMapUrl) && (
                    <div className="space-y-2 rounded-xl bg-[#F3EFE8] p-3 text-center">
                      <p className="inv-serif text-xs italic text-[#403B36]">{t("inv.directionsTitle")}</p>
                      {content.directions && (
                        <p className="whitespace-pre-line break-words text-[11px] leading-5 text-[#5D554D]">{content.directions}</p>
                      )}
                      {templateMapUrl && (
                        <iframe
                          src={templateMapUrl}
                          title={t("inv.mapTitle")}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-36 w-full rounded-lg border-0"
                          allowFullScreen
                        />
                      )}
                    </div>
                  )}

                  {isSectionVisible(templateSections, "accommodation") && content.accommodation && (
                    <div className="rounded-xl bg-[#F3EFE8] p-3 text-center">
                      <p className="inv-serif text-xs italic text-[#403B36]">{t("inv.accommodationTitle")}</p>
                      <p className="mt-1 whitespace-pre-line break-words text-[11px] leading-5 text-[#5D554D]">{content.accommodation}</p>
                    </div>
                  )}

                  {isSectionVisible(templateSections, "bank") && bankAccount && (
                    <div className="rounded-xl border border-slate-200 p-3 text-center">
                      <p className="text-[11px] font-semibold text-slate-900">{t("inv.bankTransfer")}</p>
                      <p className="mt-1 font-mono text-[11px] tracking-wide text-slate-700">{bankAccount}</p>
                      <p className="mt-1 text-[10px] text-slate-500">{t("inv.bankHelp")}</p>
                    </div>
                  )}

                  {isSectionVisible(templateSections, "rsvp") && (
                    <div className="space-y-2 border-t border-[#D8D1C7] pt-4">
                      <p className="text-center text-xs font-semibold text-slate-900">{t("inv.confirmTitle")}</p>
                      <p className="text-center text-[10px] text-slate-500">{t("inv.adultsSection")}</p>
                      <div className="pointer-events-none space-y-1.5 opacity-80" aria-hidden>
                        {guestList.map((g) => (
                          <div key={g.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] text-slate-600">
                            <span className="truncate">{g.fullName}</span>
                            <span className="ml-2 shrink-0 text-[9px] uppercase tracking-wider text-slate-400">
                              {t("guest.status.pending")}
                            </span>
                          </div>
                        ))}
                      </div>
                      {isSectionVisible(templateSections, "accommodationQuestion") && (
                        <p className="text-center text-[10px] text-slate-500">{t("inv.accommodationQuestion")}</p>
                      )}
                      <div className="pointer-events-none rounded-lg bg-[#7A6A5A] py-2 text-center text-[11px] font-semibold text-white opacity-90">
                        {t("inv.saveResponse")}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* QR */}
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-semibold text-slate-800">{t("invman.qr")}</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrUrl} alt={t("invman.qr")} className="h-36 w-36 rounded-lg border border-slate-100 bg-white object-contain" />
              {(() => {
                const wa = whatsappShareLink();
                return (
                  <a
                    href={wa ?? qrUrl}
                    target="_blank"
                    rel="noopener"
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    {wa ? t("invman.sendInvitation") : t("invman.qr")}
                  </a>
                );
              })()}
            </div>
          </div>
        </div>

        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        {success && <p className="mt-3 text-sm text-green-600">{success}</p>}

        <div className="mt-4 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="tap-min rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">
            {t("invman.cancel")}
          </button>
          <button type="button" onClick={handleSave} disabled={loading}
            className="tap-min rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50">
            {loading ? t("common.saving") : t("invman.save")}
          </button>
        </div>
      </div>
    </div>
  );
}