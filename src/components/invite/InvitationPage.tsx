"use client";

/**
 * The guest page: page chrome (envelope, background, locale switcher) around
 * `InvitationSheet`, plus the one thing only the real page may do — persist the
 * RSVP. The invitation itself lives in the sheet so both previews render the
 * exact same markup instead of a hand-written approximation.
 */
import { useState } from "react";
import { isValidHexColor } from "@/lib/invitation";
import type { InvitationView } from "@/lib/invitation-public";
import { mergeCustomTags } from "@/lib/guests";
import { translate, type Locale } from "@/lib/i18n";
import LocaleSwitcher from "@/components/LocaleSwitcher";
import EnvelopeIntro from "./EnvelopeIntro";
import InvitationSheet from "./InvitationSheet";
import type { GuestDraft } from "./guest-draft";

const FALLBACK_PRIMARY = "#B76E79";
const FALLBACK_ACCENT = "#F7E7CE";
const FALLBACK_BACKGROUND = "#FCFAF6";
const FALLBACK_TEXT = "#403B36";

interface InvitationPageProps {
  view: InvitationView;
  locale: Locale;
}

export default function InvitationPage({ view, locale }: InvitationPageProps) {
  const [currentView, setCurrentView] = useState<InvitationView>(view);
  const { content } = currentView;

  const t = (key: string) => translate(locale, key);

  // Same validation + fallbacks as InvitationSheet, so the envelope the
  // guest sees first wears exactly the colours the sheet (and therefore
  // the template preview) uses. Empty stored values count as missing:
  // `isValidHexColor("")` is true, but an empty style would silently fall
  // back to inherited page colours instead of the role colour.
  const chosenColor = (value: string, fallback: string) =>
    value && isValidHexColor(value) ? value : fallback;
  const primary = chosenColor(content.colors.primary, FALLBACK_PRIMARY);
  const accent = chosenColor(content.colors.accent, FALLBACK_ACCENT);
  const background = chosenColor(content.colors.background, FALLBACK_BACKGROUND);
  const textColor = chosenColor(content.colors.text, FALLBACK_TEXT);

  const coupleTitle =
    [content.titleA, content.titleB].filter(Boolean).join(" & ") ||
    [currentView.wedding.coupleNameA, currentView.wedding.coupleNameB]
      .filter(Boolean)
      .join(" & ") ||
    t("inv.ours");

  // Short date for the envelope card (e.g. "12 · septiembre · 2026").
  const cardDate = (() => {
    if (!content.date) return undefined;
    const d = new Date(`${content.date}T00:00`);
    if (Number.isNaN(d.getTime())) return content.date;
    return d
      .toLocaleDateString(locale === "en" ? "en-GB" : "es-ES", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
      .replace(/ /g, " · ");
  })();

  /** Persist the drafts; the API answers with the refreshed view. */
  async function submit(drafts: Record<string, GuestDraft>): Promise<InvitationView | null> {
    const guests = Object.entries(drafts).map(([id, d]) => ({
      id,
      rsvpStatus: d.rsvpStatus,
      plusOneName: d.bringsPlusOne ? d.plusOneName.trim() || null : null,
      allergies: mergeCustomTags(d.selectedAllergies, d.allergyOther),
      musicPrefs: mergeCustomTags(d.selectedGenres, d.genreOther),
      favoriteSong: d.favoriteSong.trim() || null,
      needsAccommodation: d.needsAccommodation,
    }));
    const res = await fetch("/api/rsvp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guests }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || t("inv.errSave"));
    return (data.view as InvitationView) ?? null;
  }

  return (
    <EnvelopeIntro
      primary={primary}
      accent={accent}
      background={background}
      text={textColor}
      coupleTitle={coupleTitle}
      cardDate={cardDate}
      envelopeDate={cardDate}
      locale={locale}
    >
      <main
        className="min-h-screen px-4 py-10 sm:px-6"
        style={{
          backgroundColor: background,
          color: textColor,
        }}
      >
        <div className="mx-auto w-full max-w-2xl">
          <div className="mb-4 flex justify-end">
            <LocaleSwitcher locale={locale} />
          </div>
          <InvitationSheet view={currentView} locale={locale} onSubmit={submit} />
        </div>
      </main>
    </EnvelopeIntro>
  );
}
