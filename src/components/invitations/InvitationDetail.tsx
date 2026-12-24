"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  fillInvitationContentFromTemplate,
  type InvitationContent,
} from "@/lib/invitation-inline";
import { DEFAULT_TEMPLATE, normalizeTemplateContent } from "@/lib/invitation";
import { musicGenresOf } from "@/lib/music";
import { translate, type Locale } from "@/lib/i18n";
import type { InvitationView, PublicGuest } from "@/lib/invitation-public";
import InvitationSheet from "@/components/invite/InvitationSheet";
import SendInvitationButton from "./SendInvitationButton";
import { invitationHasPhone } from "@/lib/invitations";

export interface InvitationDetailBase {
  id: string;
  title: string;
  content?: unknown;
  guests: Array<PublicGuest & { phone: string | null }>;
}

const inputClassName =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none";

export default function InvitationDetail({
  invitation,
  venue,
  coupleNameA = "",
  coupleNameB = "",
  slug,
  baseUrl,
  locale,
  templateSections = [],
  templateTextDiffers = false,
  templateMapUrl = "",
  templateContent,
  bankAccount = "",
  musicGenres = [],
  onClose,
  onSaved,
}: {
  invitation: InvitationDetailBase;
  venue: string;
  /** The couple's names as the real invitation prints them (preview title). */
  coupleNameA?: string;
  coupleNameB?: string;
  slug: string;
  baseUrl: string;
  locale: Locale;
  /** Template-level section whitelist (empty = legacy → everything visible). */
  templateSections?: string[];
  /** Map embed from the linked template — the invitation renders it too. */
  templateMapUrl?: string;
  /** Selected template's text — blank editor fields fill from it. */
  templateContent?: unknown;
  /** Couple's IBAN, shown when the "bank" section is visible. */
  bankAccount?: string;
  /** The couple's own genre list (empty = the defaults). */
  musicGenres?: string[];
  /** True when this invitation's custom text differs from its template. */
  templateTextDiffers?: boolean;
  onClose: () => void;
  onSaved?: (updated: { id: string; content?: unknown; guests?: InvitationDetailBase["guests"] }) => void;
}) {
  const router = useRouter();
  // Blank text fields start filled from the selected template, exactly like
  // the real invitation renders (template text under invitation overrides).
  const initial = fillInvitationContentFromTemplate(invitation.content, templateContent);
  const [content, setContent] = useState<InvitationContent>(initial);
  const [guestList, setGuestList] = useState(invitation.guests);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [differs, setDiffers] = useState(templateTextDiffers);

  useEffect(() => {
    setContent(fillInvitationContentFromTemplate(invitation.content, templateContent));
    setGuestList(invitation.guests);
  }, [invitation.id, invitation.content, invitation.guests, templateContent]);

  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);
  const qrUrl = `/api/invitation/${invitation.id}/qr`;

  /**
   * The preview renders through the guest page's own component, fed with this
   * invitation's content and invitees — same markup, same sections, same RSVP
   * cards (allergies included), so it cannot disagree with what the guest sees.
   */
  const previewView: InvitationView = {
    token: invitation.id,
    wedding: {
      // The couple's real names — the preview title is NOT the invitation's
      // panel title. Content titles mirror buildInvitationView's fallback.
      coupleNameA,
      coupleNameB,
    },
    content: {
      ...DEFAULT_TEMPLATE,
      ...content,
      titleA: content.titleA || coupleNameA,
      titleB: content.titleB || coupleNameB,
      venue,
      mapUrl: templateMapUrl,
      // Bank-help line mirrors buildInvitationView: this invitation's
      // override wins, blank falls back to the linked template's text.
      bankHelp: content.bankHelp || normalizeTemplateContent(templateContent).bankHelp,
      imageUrl: content.imageUrl || normalizeTemplateContent(templateContent).imageUrl,
      colors: normalizeTemplateContent(templateContent).colors,
      sections: templateSections,
    },
    invitees: guestList,
    greeting: "",
    bankAccount: bankAccount || null,
    // Mirror the real page: the sheet paints inline.imageUrl, so a
    // template-only image must reach it here too.
    inline: {
      imageUrl:
        content.imageUrl || normalizeTemplateContent(templateContent).imageUrl,
    },
    musicGenres: musicGenresOf({ musicGenres }),
  };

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
      setContent(fillInvitationContentFromTemplate(data.invitation?.content, templateContent));
      setDiffers(false);
      onSaved?.({ id: invitation.id, content: data.invitation?.content });
      router.refresh();
    } catch {
      setError(t("invman.templateError"));
    }
  }

  function set<K extends keyof InvitationContent>(key: K, value: InvitationContent[K]) {
    setContent((c) => ({ ...c, [key]: value }));
  }

  function updatePlusOne(guestId: string, name: string) {
    setGuestList((prev) =>
      prev.map((g) => (g.id === guestId ? { ...g, plusOneName: name || null } : g))
    );
  }

  /** Move a guest one step in the order their names print on the invitation. */
  function moveGuest(guestId: string, dir: -1 | 1) {
    setGuestList((prev) => {
      const i = prev.findIndex((g) => g.id === guestId);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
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
        body: JSON.stringify({
          ...content,
          guestOrder: guestList.map((g) => g.id),
        }),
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

            {/* Bank help (line under the bank account) */}
            <div>
              <p className="mb-1 text-sm font-medium text-slate-700">{t("tpl.bankHelpTextLabel")}</p>
              <p className="mb-1 text-xs text-slate-500">{t("tpl.bankHelp")}</p>
              <textarea
                className={inputClassName}
                rows={2}
                value={content.bankHelp}
                onChange={(e) => set("bankHelp", e.target.value)}
                placeholder={normalizeTemplateContent(templateContent).bankHelp || t("inv.bankHelp")}
              />
            </div>

            {/* Guest order on the invitation */}
            {guestList.length > 1 && (
              <div>
                <p className="mb-1 text-sm font-medium text-slate-700">{t("invman.guestOrderTitle")}</p>
                <p className="mb-2 text-xs text-slate-500">{t("invman.guestOrderHint")}</p>
                <ol className="space-y-1 rounded-xl border border-slate-200 p-3">
                  {guestList.map((g, idx) => (
                    <li key={g.id} className="flex items-center gap-2 text-sm">
                      <span className="w-5 shrink-0 text-xs text-slate-400">{idx + 1}.</span>
                      <span className="min-w-0 flex-1 truncate text-slate-700">{g.fullName}</span>
                      {g.phone ? <span className="shrink-0 text-xs text-slate-400">{g.phone}</span> : null}
                      <button
                        type="button"
                        onClick={() => moveGuest(g.id, -1)}
                        disabled={idx === 0}
                        aria-label={`${t("invman.moveUp")}: ${g.fullName}`}
                        className="tap-min shrink-0 rounded-md border border-slate-300 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ↑ {t("invman.moveUp")}
                      </button>
                      <button
                        type="button"
                        onClick={() => moveGuest(g.id, 1)}
                        disabled={idx === guestList.length - 1}
                        aria-label={`${t("invman.moveDown")}: ${g.fullName}`}
                        className="tap-min shrink-0 rounded-md border border-slate-300 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ↓ {t("invman.moveDown")}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}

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

          {/* Right: the real invitation — the guest page's renderer, not a copy */}
          <div className="flex flex-col gap-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-slate-400">{t("invman.preview")}</p>
            <div className="overflow-hidden rounded-[2rem] border border-[#D8D1C7] shadow-[0_12px_40px_rgba(93,79,63,0.10)]">
              <div className="max-h-[62vh] overflow-y-auto overscroll-contain">
                <InvitationSheet view={previewView} locale={locale} />
              </div>
            </div>

            {/* QR */}
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-semibold text-slate-800">{t("invman.qr")}</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrUrl} alt={t("invman.qr")} className="h-36 w-36 rounded-lg border border-slate-100 bg-white object-contain" />
              {(() => {
                // Blocked like the manager card: with no phone-bearing guest
                // the invitation is unreachable, so there is nothing to send.
                if (!invitationHasPhone(invitation.guests)) {
                  return (
                    <p
                      role="alert"
                      className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
                    >
                      {t("invman.noPhoneMessage")}
                    </p>
                  );
                }
                return (
                  <SendInvitationButton
                    guests={invitation.guests}
                    invitationId={invitation.id}
                    slug={slug}
                    baseUrl={baseUrl}
                    locale={locale}
                    fallbackHref={qrUrl}
                    buttonClassName="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                    label={slug ? t("invman.sendInvitation") : t("invman.qr")}
                  />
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