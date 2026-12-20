/**
 * One invitation renderer, used by the guest page and by both previews.
 *
 * There used to be three hand-written copies (the page, the template editor,
 * "live preview" and the per-invitation panel preview) that drifted apart:
 * the previews dropped sections, clamped text and showed a fake one-line RSVP
 * with no allergies. Anything a guest sees must be born here, so a preview
 * cannot disagree with the real invitation — it can only wrap sections with
 * its own chrome (the editor's visibility switches).
 */
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  isValidHexColor,
  isSectionVisible,
  type SectionKey,
} from "@/lib/invitation";
import { ALLERGY_OPTIONS } from "@/lib/guests";
import type { InvitationView } from "@/lib/invitation-public";
import { translate, type Locale } from "@/lib/i18n";
import GuestCard from "./GuestCard";
import { initDraft, type GuestDraft } from "./guest-draft";

const FALLBACK_PRIMARY = "#B76E79";
const FALLBACK_ACCENT = "#F7E7CE";

/** Why a section body is null: switched off, or switched on but empty. */
export type SectionState = "shown" | "hidden" | "empty";

export type SectionChrome = (
  key: SectionKey,
  body: ReactNode | null,
  state: SectionState
) => ReactNode;

export interface InvitationSheetProps {
  view: InvitationView;
  locale: Locale;
  /** Preview-only: wraps each section with its own header and switch. */
  chrome?: SectionChrome;
  /** Real page only: persists the drafts. Previews leave it out. */
  onSubmit?: (drafts: Record<string, GuestDraft>) => Promise<InvitationView | null>;
}

export default function InvitationSheet({
  view,
  locale,
  chrome,
  onSubmit,
}: InvitationSheetProps) {
  const { content, wedding, invitees, bankAccount } = view;
  // The couple's own genres; guests only ever pick from these.
  const genres = view.musicGenres ?? [];

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) =>
      translate(locale, key, vars),
    [locale]
  );

  const primary = isValidHexColor(content.colors.primary)
    ? content.colors.primary
    : FALLBACK_PRIMARY;
  const accent = isValidHexColor(content.colors.accent)
    ? content.colors.accent
    : FALLBACK_ACCENT;

  const [drafts, setDrafts] = useState<Record<string, GuestDraft>>(() => {
    const map: Record<string, GuestDraft> = {};
    for (const g of invitees) map[g.id] = initDraft(g, genres);
    return map;
  });

  const [expandedGuests, setExpandedGuests] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!content.date) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [content.date]);

  const countdown = (() => {
    if (!content.date) return null;
    const target = new Date(`${content.date}T${content.time || "00:00"}`).getTime();
    const diff = target - now;
    if (!Number.isFinite(target) || diff <= 0) return null;
    const days = Math.floor(diff / 86_400_000);
    const hours = Math.floor((diff % 86_400_000) / 3_600_000);
    const minutes = Math.floor((diff % 3_600_000) / 60_000);
    return { days, hours, minutes };
  })();

  const coupleTitle =
    [content.titleA, content.titleB].filter(Boolean).join(" & ") ||
    [wedding.coupleNameA, wedding.coupleNameB].filter(Boolean).join(" & ") ||
    t("inv.ours");

  const adults = invitees.filter((g) => !g.isChild);
  const children = invitees.filter((g) => g.isChild);

  const toggleExpand = useCallback((id: string) => {
    setExpandedGuests((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const updateGuest = useCallback((id: string, patch: Partial<GuestDraft>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }, []);

  const setStatusAndExpand = useCallback(
    (id: string, status: GuestDraft["rsvpStatus"]) => {
      // A changed answer invalidates any previous save result.
      setMessage(null);
      updateGuest(id, {
        // Clicking the already-active button resets it to pending.
        rsvpStatus: status === drafts[id]?.rsvpStatus ? "pending" : status,
      });
      setExpandedGuests((prev) => {
        if (prev.has(id)) return prev;
        return new Set(prev).add(id);
      });
    },
    [updateGuest, drafts]
  );

  // Saving is gated on attendance: every guest must have answered the
  // attendance question (confirmed or declined) — a "pending" guest has not
  // confirmed attendance yet, so there is nothing saveable for them.
  const hasPending = Object.values(drafts).some((d) => d.rsvpStatus === "pending");

  function scrollToPendingAttendance() {
    const targetId = [...adults, ...children].find(
      (g) => drafts[g.id]?.rsvpStatus === "pending"
    )?.id;
    document
      .getElementById(targetId ? `guest-attendance-${targetId}` : "rsvp-section")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onSubmit) return;
    if (hasPending) {
      // Don't save silently: show the red banner (already rendered while
      // anyone is pending) and take the guest to the attendance buttons.
      scrollToPendingAttendance();
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const updated = await onSubmit(drafts);
      if (updated)
        setDrafts(
          Object.fromEntries(updated.invitees.map((g) => [g.id, initDraft(g, genres)]))
        );
      setMessage({ kind: "success", text: t("inv.okSaved") });
    } catch (err) {
      setMessage({
        kind: "error",
        text: err instanceof Error && err.message ? err.message : t("inv.errNetwork"),
      });
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * Gate a section: previews get called for every key (so a hidden section
   * keeps its switch), the real page just drops what isn't visible.
   */
  const sec = (key: SectionKey, body: ReactNode | null) => {
    const visible = isSectionVisible(content.sections, key);
    if (!chrome) return visible ? body : null;
    return chrome(key, visible ? body : null, !visible ? "hidden" : body ? "shown" : "empty");
  };

  const detail = (label: string, value: string, serif?: boolean) =>
    value ? (
      <p className="text-sm">
        <span className="font-semibold text-slate-500">{label}: </span>
        {serif ? <span className="inv-serif text-base">{value}</span> : value}
      </p>
    ) : null;

  const detailsNode =
    content.date || content.time || content.venue ? (
      <>
        {detail(t("inv.dateLabel"), content.date, true)}
        {detail(t("inv.timeLabel"), content.time, true)}
        {detail(t("inv.venueLabel"), content.venue, true)}
      </>
    ) : null;

  const dressNode = detail(t("inv.dressCodeLabel"), content.dressCode);
  const hasDetails = !!detailsNode || !!dressNode;

  const directionsNode = content.directions ? (
    <section className="min-w-0 rounded-2xl bg-[#F3EFE8] p-5 text-center">
      <h2 className="inv-serif text-xl italic font-normal">{t("inv.directionsTitle")}</h2>
      <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-[#5D554D]">
        {content.directions}
      </p>
    </section>
  ) : null;

  const accommodationNode = content.accommodation ? (
    <section className="min-w-0 rounded-2xl bg-[#F3EFE8] p-5 text-center">
      <h2 className="inv-serif text-xl italic font-normal">{t("inv.accommodationTitle")}</h2>
      <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-[#5D554D]">
        {content.accommodation}
      </p>
    </section>
  ) : null;

  const mapNode = content.mapUrl ? (
    <div className="overflow-hidden rounded-2xl border border-[#D8D1C7] bg-[#FCFAF6]">
      <iframe
        src={content.mapUrl}
        title={t("inv.mapTitle")}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="h-72 w-full border-0"
        allowFullScreen
      />
    </div>
  ) : null;

  // The map belongs to "How to get there": it lives INSIDE the directions
  // section (shown/hidden with it), not after accommodation.
  const directionsBody =
    directionsNode || mapNode ? (
      <div className="space-y-4">
        {directionsNode}
        {mapNode}
      </div>
    ) : null;

  return (
    <div
      className="overflow-hidden rounded-[2rem] border border-[#D8D1C7] bg-[#FCFAF6] shadow-[0_18px_60px_rgba(93,79,63,0.12)]"
      style={{ borderColor: `${primary}55` }}
    >
      {view.inline.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={view.inline.imageUrl}
          alt={t("inv.invitation")}
          className="max-h-72 w-full object-cover"
        />
      )}

      <div className="relative px-6 py-12 text-center sm:px-10" style={{ backgroundColor: `${accent}66` }}>
        <p className="text-[10px] uppercase tracking-[0.36em] text-[#7A6A5A]">{t("inv.invitation")}</p>
        <div className="mx-auto mt-5 h-px w-14" style={{ backgroundColor: primary }} />
        <h1 className="inv-serif mt-5 text-4xl font-normal italic tracking-wide text-[#403B36] sm:text-5xl">
          {coupleTitle}
        </h1>
        {invitees.length > 0 && (
          <p className="mt-5 text-xs uppercase tracking-[0.18em] text-[#8B8176]">
            {t("inv.forLabel")} {invitees.map((g) => g.fullName).join(", ")}
          </p>
        )}
      </div>

      <div className="space-y-8 px-6 py-9 sm:px-10">
        {sec(
          "message",
          content.message ? (
            <p className="inv-serif mx-auto max-w-xl text-center text-xl italic leading-relaxed text-[#5D554D]">
              {content.message}
            </p>
          ) : null
        )}

        {sec(
          "countdown",
          countdown ? (
            <section className="border-y border-[#D8D1C7] py-5 text-center" aria-label={t("inv.countdown")}>
              <p className="text-[10px] uppercase tracking-[0.28em] text-[#8B8176]">{t("inv.countdown")}</p>
              <div className="mt-3 flex justify-center gap-6 text-[#7A6A5A]">
                <div>
                  <strong className="inv-serif block text-3xl font-normal">{countdown.days}</strong>
                  <span className="text-[10px] uppercase tracking-wider">{t("inv.days")}</span>
                </div>
                <div>
                  <strong className="inv-serif block text-3xl font-normal">{countdown.hours}</strong>
                  <span className="text-[10px] uppercase tracking-wider">{t("inv.hours")}</span>
                </div>
                <div>
                  <strong className="inv-serif block text-3xl font-normal">{countdown.minutes}</strong>
                  <span className="text-[10px] uppercase tracking-wider">{t("inv.minutes")}</span>
                </div>
              </div>
            </section>
          ) : null
        )}

        {hasDetails &&
          (chrome ? (
            <>
              {sec("details", detailsNode)}
              {sec("dressCode", dressNode)}
            </>
          ) : (
            <div className="grid gap-3 rounded-2xl bg-[#F3EFE8] p-5 text-center sm:grid-cols-2">
              {sec("details", detailsNode)}
              {sec("dressCode", dressNode)}
            </div>
          ))}

        {sec(
          "schedule",
          content.schedule ? (
            <section className="border-t border-[#D8D1C7] pt-6">
              <h2 className="inv-serif text-center text-2xl italic font-normal text-[#403B36]">
                {t("inv.scheduleTitle")}
              </h2>
              <p className="mt-3 whitespace-pre-line text-center text-sm leading-7 text-[#5D554D]">
                {content.schedule}
              </p>
            </section>
          ) : null
        )}

        {(directionsBody || accommodationNode) && (
          <div className="space-y-4">
            {chrome ? (
              <>
                {sec("directions", directionsBody)}
                {sec("accommodation", accommodationNode)}
              </>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {sec("directions", directionsBody)}
                {sec("accommodation", accommodationNode)}
              </div>
            )}
          </div>
        )}

        {sec(
          "bank",
          bankAccount ? (
            <div className="rounded-2xl border border-slate-200 p-5">
              <p className="text-sm font-semibold text-slate-900">{t("inv.bankTransfer")}</p>
              <p className="mt-2 font-mono text-sm tracking-wide text-slate-700">{bankAccount}</p>
              <p className="mt-2 text-xs text-slate-500">
                {content.bankHelp?.trim() ? content.bankHelp : t("inv.bankHelp")}
              </p>
            </div>
          ) : null
        )}

        {sec("rsvp", (
          <form
            onSubmit={handleSubmit}
            id="rsvp-section"
            className="scroll-mt-4 space-y-5"
          >
            <h2 className="text-lg font-semibold text-slate-900">{t("inv.confirmTitle")}</h2>

            {adults.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {t("inv.adultsSection")}
                </p>
                <div className="space-y-2">
                  {adults.map((g) => (
                    <div
                      key={g.id}
                      id={`guest-attendance-${g.id}`}
                      className="scroll-mt-4"
                    >
                      <GuestCard
                        g={g}
                        draft={drafts[g.id] ?? initDraft(g, genres)}
                        primary={primary}
                        isExpanded={expandedGuests.has(g.id)}
                        onToggle={toggleExpand}
                        onStatusChange={setStatusAndExpand}
                        onUpdate={updateGuest}
                        t={t}
                        showAccommodation={isSectionVisible(content.sections, "accommodationQuestion")}
                        genres={genres}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {children.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {t("inv.childrenSection")}
                </p>
                <div className="space-y-2">
                  {children.map((g) => (
                    <div
                      key={g.id}
                      id={`guest-attendance-${g.id}`}
                      className="scroll-mt-4"
                    >
                      <GuestCard
                        g={g}
                        draft={drafts[g.id] ?? initDraft(g, genres)}
                        primary={primary}
                        isExpanded={expandedGuests.has(g.id)}
                        onToggle={toggleExpand}
                        onStatusChange={setStatusAndExpand}
                        onUpdate={updateGuest}
                        t={t}
                        showAccommodation={isSectionVisible(content.sections, "accommodationQuestion")}
                        genres={genres}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {hasPending && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-center text-sm font-semibold text-red-700"
              >
                {t("inv.pendingHint")}
              </div>
            )}

            {message && (
              <p
                role={message.kind === "success" ? "status" : "alert"}
                className={`rounded-xl border px-4 py-3 text-center text-sm font-semibold ${
                  message.kind === "success"
                    ? "border-green-300 bg-green-50 text-green-800"
                    : "border-red-300 bg-red-50 text-red-700"
                }`}
              >
                {message.text}
              </p>
            )}

            <button
              type={onSubmit ? "submit" : "button"}
              disabled={submitting}
              aria-disabled={hasPending || submitting}
              className={`tap-min w-full rounded-xl py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 ${
                hasPending ? "cursor-not-allowed opacity-50" : ""
              }`}
              style={{ backgroundColor: primary }}
            >
              {submitting ? t("inv.saving") : t("inv.saveResponse")}
            </button>
          </form>
        ))}

        {/* Not a block of its own on the page: the switch drives the question
            rendered inside every guest card, so previews get a body-less hook. */}
        {chrome ? sec("accommodationQuestion", null) : null}
      </div>
    </div>
  );
}
