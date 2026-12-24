"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicGuest } from "@/lib/invitation-public";
import { translate, type Locale } from "@/lib/i18n";
import { buildInvitationUrl } from "@/lib/qr";
import { ensureInternational } from "@/lib/phone-prefix";
import { invitationHasPhone } from "@/lib/invitations";
import { matchesGuestSearch } from "@/lib/guest-view";
import { invitationTextDiffers } from "@/lib/invitation-sync";
import type { TemplateContent } from "@/lib/invitation";
import InvitationDetail from "./InvitationDetail";

/** A guest selectable for grouping into an invitation. */
export interface InviteeOption {
  id: string;
  fullName: string;
  alias: string | null;
  phone: string | null;
  invitationId: string | null;
}

/** An invitation as rendered by the manager. */
export interface ManagerInvitation {
  id: string;
  title: string;
  content?: unknown;
  /** Manual "sent" tracking set from the panel. */
  sent: boolean;
  /** Template this invitation renders (resolved server-side). */
  templateId?: string | null;
  /** Section whitelist of that template (drives the detail preview). */
  templateSections?: string[];
  /** Map embed of that template (the invitation renders it too). */
  templateMapUrl?: string;
  /** Normalized content of that template (fills the detail editor's text). */
  templateContent?: unknown;
  /** Custom text differs from the linked template → show the notice. */
  templateTextDiffers?: boolean;
  /** The invitees, redacted exactly like the public page sees them. */
  guests: Array<PublicGuest & { phone: string | null }>;
}

/**
 * The couple's invitation manager: lists every personalised invitation and lets
 * them create a new one by hand-picking a guest / couple / group of guests.
 * Creating one links the chosen guests to it; their phones become the
 * invitation's acceptedPhones, and the QR page lists it immediately.
 */
export default function InvitationsManager({
  invitations: initial,
  guests,
  venue,
  coupleNameA,
  coupleNameB,
  bankAccount,
  musicGenres,
  slug,
  baseUrl,
  locale,
  templates,
}: {
  invitations: ManagerInvitation[];
  guests: InviteeOption[];
  venue: string;
  /** The couple's names as the real invitation prints them (preview title). */
  coupleNameA: string;
  coupleNameB: string;
  /** Couple's IBAN, rendered in the preview when the bank section is on. */
  bankAccount: string;
  /** The couple's genre list, so the preview offers the same chips. */
  musicGenres: string[];
  slug: string;
  baseUrl: string;
  locale: Locale;
  /** Named templates the couple can assign per invitation. */
  templates: Array<{ id: string; name: string; version: number; content?: unknown }>;
}) {
  const router = useRouter();
  const [invitations, setInvitations] = useState(initial);
  const [detail, setDetail] = useState<ManagerInvitation | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [templateOf, setTemplateOf] = useState<Record<string, string | null>>(
    () => Object.fromEntries(initial.map((inv) => [inv.id, inv.templateId ?? null]))
  );
  const [differsOf, setDiffersOf] = useState<Record<string, boolean>>(
    () =>
      Object.fromEntries(
        initial.map((inv) => [inv.id, Boolean(inv.templateTextDiffers)])
      )
  );
  const [newTemplateId, setNewTemplateId] = useState(templates[0]?.id ?? "");
  const [templateNotice, setTemplateNotice] = useState("");
  const [guestSearch, setGuestSearch] = useState("");
  const filteredGuests = guests.filter((g) => matchesGuestSearch(g, guestSearch));

  async function changeTemplate(invitationId: string, templateId: string) {
    setTemplateNotice("");
    const res = await fetch(`/api/invitations/${invitationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId }),
    });
    if (!res.ok) {
      setTemplateNotice(t("invman.templateError"));
      return;
    }
    setTemplateOf((prev) => ({ ...prev, [invitationId]: templateId }));
    // Keep the card's row pointed at the newly selected template (sections,
    // map, and the text the detail editor fills from), and recompute the
    // differs flag locally — router.refresh alone does not reseed state.
    const tpl = templates.find((item) => item.id === templateId)?.content;
    const tplNorm = tpl as TemplateContent | undefined;
    setInvitations((prev) =>
      prev.map((inv) =>
        inv.id === invitationId
          ? {
              ...inv,
              templateId,
              templateContent: tpl,
              templateSections: tplNorm?.sections ?? [],
              templateMapUrl: tplNorm?.mapUrl ?? "",
            }
          : inv
      )
    );
    setDiffersOf((prev) => ({
      ...prev,
      [invitationId]: invitationTextDiffers(
        invitations.find((i) => i.id === invitationId)?.content,
        tpl
      ),
    }));
    // Text is untouched; refresh recomputes whether it still matches.
    router.refresh();
  }

  async function useTemplateText(invitationId: string) {
    setTemplateNotice("");
    const res = await fetch(`/api/invitations/${invitationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ useTemplateText: true }),
    });
    if (!res.ok) {
      setTemplateNotice(t("invman.templateError"));
      return;
    }
    setDiffersOf((prev) => ({ ...prev, [invitationId]: false }));
    router.refresh();
  }

  // Group invitations by sent status: unsent first (actionable), then sent.
  const sortedInvitations = invitations.slice().sort((a, b) =>
    Number(a.sent) - Number(b.sent)
  );

  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);
  const inputClassName =
    "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none";

  /** Build a wa.me deep link prefilling the message with the invitation link. */
  function whatsappShareLink(inv: ManagerInvitation): string | null {
    const firstWithPhone = inv.guests.find(
      (g) => g.phone && g.phone.trim().length > 0
    );
    if (!firstWithPhone?.phone || !slug) return null;
    const url = buildInvitationUrl({
      baseUrl,
      slug,
      invitationId: inv.id,
    });
    const text = t("invman.whatsappMessage", { url });
    const e164 = ensureInternational(firstWithPhone.phone);
    if (!e164) return null;
    // wa.me expects just the digits (no leading "+").
    return `https://wa.me/${encodeURIComponent(e164.replace(/^\+/, ""))}?text=${encodeURIComponent(text)}`;
  }

  function toggleGuest(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError("");
    if (!title.trim()) {
      setError(t("invman.errTitle"));
      return;
    }
    if (selected.size === 0) {
      setError(t("invman.errNoGuests"));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          guestIds: [...selected],
          templateId: newTemplateId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error === "guest not found" ? t("invman.errGuest") : t("invman.errSave"));
        return;
      }
      setTitle("");
      setSelected(new Set());
      setGuestSearch("");
      setShowForm(false);
      const createdTemplateId =
        (data.invitation.templateId as string | undefined) ?? newTemplateId ?? null;
      const createdTpl = templates.find((item) => item.id === createdTemplateId)
        ?.content as TemplateContent | undefined;
      if (createdTemplateId) {
        setTemplateOf((prev) => ({ ...prev, [data.invitation.id]: createdTemplateId }));
      }
      setInvitations((prev) => [
        { id: data.invitation.id, title: data.invitation.title, content: data.invitation.content, sent: false, templateId: createdTemplateId, templateContent: createdTpl, templateSections: createdTpl?.sections ?? [], templateMapUrl: createdTpl?.mapUrl ?? "",        guests: data.invitation.guests.map((g: Record<string, unknown>) => ({
          // The route returns plated guests: `fullName` is already the name
          // shown on the invitation (name-in-invitation, else nickname).
          id: g.id as string,
          fullName: g.fullName as string,
          alias: (g.alias as string | null) ?? null,
          phone: (g.phone as string | null) ?? null,
          isChild: Boolean(g.isChild),
          allergies: (g.allergies as string[]) ?? [],
          musicPrefs: (g.musicPrefs as string[]) ?? [],
          favoriteSong: (g.favoriteSong as string | null) ?? null,
          plusOneAllowed: Boolean(g.plusOneAllowed),
          plusOneName: (g.plusOneName as string | null) ?? null,
          rsvpStatus: (g.rsvpStatus as "pending" | "confirmed" | "declined") ?? "pending",
          needsAccommodation: (g.needsAccommodation as boolean | null) ?? null,
        })) },
        ...prev,
      ]);
      router.refresh();
    } catch {
      setError(t("invman.errNetwork"));
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm(t("invman.confirmDelete"))) return;
    try {
      const res = await fetch(`/api/invitations/${id}`, { method: "DELETE" });
      if (!res.ok) return;
      setInvitations((prev) => prev.filter((i) => i.id !== id));
      router.refresh();
    } catch {
      // silent — list refresh on next interaction covers it
    }
  }

  /** Optimistically flip the manual "sent" flag for an invitation. */
  function toggleSent(id: string) {
    const target = invitations.find((i) => i.id === id);
    if (!target) return;
    const next = !target.sent;
    // An invitation with no phone-bearing guest can never be accessed —
    // marking it sent would be a lie; the card shows why instead.
    if (next && !invitationHasPhone(target.guests)) return;
    // Optimistic update, then persist; revert on failure.
    setInvitations((prev) =>
      prev.map((i) => (i.id === id ? { ...i, sent: next } : i))
    );
    void fetch(`/api/invitations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sent: next }),
    })
      .then((res) => {
        if (!res.ok) revertSent(id);
      })
      .catch(() => revertSent(id));
  }

  function revertSent(id: string) {
    setInvitations((prev) =>
      prev.map((i) => (i.id === id ? { ...i, sent: !i.sent } : i))
    );
  }

  return (
    <div className="space-y-6">
      <button
        onClick={() => setShowForm((v) => !v)}
        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
      >
        {showForm ? t("common.cancel") : t("invman.create")}
      </button>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
        >
          <label className="block text-sm font-medium text-slate-700" htmlFor="inv-title">
            {t("invman.titleLabel")} *
          </label>
          <input
            id="inv-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClassName}
            placeholder={t("invman.titlePlaceholder")}
            autoFocus
          />

          <label className="block text-sm font-medium text-slate-700">
            {t("invman.templateLabel")}
            <select
              value={newTemplateId}
              onChange={(e) => setNewTemplateId(e.target.value)}
              className={`mt-1 ${inputClassName}`}
              required
            >
              {templates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · v{item.version}
                </option>
              ))}
            </select>
          </label>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">
              {t("invman.guestsLabel")} ({selected.size})
            </p>
            {guests.length === 0 ? (
              <p className="text-sm text-slate-400">{t("invman.noGuests")}</p>
            ) : (
              <>
                <input
                  type="search"
                  value={guestSearch}
                  onChange={(e) => setGuestSearch(e.target.value)}
                  className={`${inputClassName} mb-2`}
                  placeholder={t("invman.guestSearch")}
                  aria-label={t("invman.guestSearch")}
                />
                {filteredGuests.length === 0 ? (
                  <p className="text-sm text-slate-400">{t("invman.noGuestMatches")}</p>
                ) : (
              <div className="grid max-h-64 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2">
                {filteredGuests.map((g) => {
                  const checked = selected.has(g.id);
                  const alreadyInvited = g.invitationId !== null;
                  return (
                    <label
                      key={g.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ${
                        alreadyInvited
                          ? "cursor-not-allowed opacity-50"
                          : checked
                            ? "bg-indigo-50 text-indigo-900"
                            : "hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked || alreadyInvited}
                        disabled={alreadyInvited}
                        onChange={() => toggleGuest(g.id)}
                        className="h-4 w-4"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {g.fullName}
                        {g.alias ? ` (${g.alias})` : ""}
                      </span>
                      {alreadyInvited ? (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                          {t("invman.alreadyInvited")}
                        </span>
                      ) : (
                        g.phone ? <span className="text-xs text-slate-400">{g.phone}</span> : null
                      )}
                    </label>
                  );
                })}
              </div>
                )}
              </>
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          >
            {loading ? t("common.saving") : t("invman.save")}
          </button>
        </form>
      )}

      {invitations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
          {t("invman.empty")}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sortedInvitations.map((inv) => (
            <li
              key={inv.id}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900">{inv.title}</h3>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setDetail(inv)}
                    className="tap-min rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                    title={t("invman.personalize")}
                  >
                    🎨 {t("invman.personalize")}
                  </button>
                  <button
                    onClick={() => handleDelete(inv.id)}
                    className="tap-min rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-red-50 hover:text-red-600"
                    aria-label={t("invman.delete")}
                    title={t("invman.delete")}
                  >
                    ✕
                  </button>
                </div>
              </div>
              {inv.guests.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">{t("invman.noGuests")}</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {inv.guests.map((g) => (
                    <li key={g.id} className="text-sm text-slate-600">
                      {g.fullName} {g.phone ? <span className="text-xs text-slate-400">{g.phone}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
              <label className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>{t("invman.templateLabel")}</span>
                <select
                  value={templateOf[inv.id] ?? inv.templateId ?? ""}
                  onChange={(e) => changeTemplate(inv.id, e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
                >
                  {(templateOf[inv.id] ?? inv.templateId ?? "") === "" && (
                    <option value="">{t("invman.templateUnset")}</option>
                  )}
                  {templates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · v{item.version}
                    </option>
                  ))}
                </select>
              </label>
              {differsOf[inv.id] && (
                <div
                  role="status"
                  className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
                >
                  <span>{t("invman.textDiffers")}</span>
                  <button
                    type="button"
                    onClick={() => useTemplateText(inv.id)}
                    className="rounded-md bg-amber-600 px-2 py-1 font-medium text-white hover:bg-amber-700"
                  >
                    {t("invman.useTemplateText")}
                  </button>
                </div>
              )}
              {(() => {
                // No phone-bearing guest → nobody can pass the OTP gate, so
                // sending is blocked outright with the reason on the card.
                if (!invitationHasPhone(inv.guests)) {
                  return (
                    <>
                      <span
                        aria-disabled="true"
                        className="mt-4 inline-flex cursor-not-allowed justify-center rounded-lg bg-slate-300 px-3 py-1.5 text-xs font-medium text-white"
                      >
                        {t("invman.sendInvitation")}
                      </span>
                      <p
                        role="alert"
                        className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
                      >
                        {t("invman.noPhoneMessage")}
                      </p>
                    </>
                  );
                }
                const wa = whatsappShareLink(inv);
                const fallback = slug
                  ? buildInvitationUrl({ baseUrl, slug, invitationId: inv.id })
                  : null;
                return (
                  <a
                    href={wa ?? fallback ?? "#"}
                    target="_blank"
                    rel="noopener"
                    className="mt-4 inline-flex justify-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    {t("invman.sendInvitation")}
                  </a>
                );
              })()}
              <label className="mt-2 flex cursor-pointer items-center justify-between gap-2 text-sm">
                <span className="text-xs text-slate-600">{t("invman.sentLabel")}</span>
                <span className="flex items-center gap-2">
                  <span className={`text-xs font-medium ${inv.sent ? "text-emerald-600" : "text-slate-400"}`}>
                    {inv.sent ? t("invman.sentYes") : t("invman.sentNo")}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={inv.sent}
                    aria-label={t("invman.sentAria")}
                    onClick={() => toggleSent(inv.id)}
                    className={`relative h-6 w-11 cursor-pointer rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                      inv.sent ? "bg-emerald-500" : "bg-slate-300"
                    }`}
                  >
                    <span
                      aria-hidden
                      className="absolute top-0 left-0 block h-6 w-6 rounded-full bg-white shadow transition-transform"
                      style={{ transform: `translateX(${inv.sent ? 20 : 2}px)` }}
                    />
                  </button>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {detail && (
        <InvitationDetail
          invitation={detail}
          venue={venue}
          coupleNameA={coupleNameA}
          coupleNameB={coupleNameB}
          slug={slug}
          baseUrl={baseUrl}
          locale={locale}
          templateSections={detail.templateSections ?? []}
          templateMapUrl={detail.templateMapUrl ?? ""}
          templateContent={detail.templateContent}
          bankAccount={bankAccount}
          musicGenres={musicGenres}
          templateTextDiffers={detail.templateTextDiffers ?? false}
          onClose={() => setDetail(null)}
          onSaved={(updated) => {
            setInvitations((prev) =>
              prev.map((inv) =>
                inv.id === updated.id ? { ...inv, content: updated.content, guests: updated.guests ?? inv.guests } : inv
              )
            );
            setDetail((prev) =>
              prev && prev.id === updated.id ? { ...prev, content: updated.content, guests: updated.guests ?? prev.guests } : prev
            );
          }}
        />
      )}
    </div>
  );
}