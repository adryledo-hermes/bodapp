"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_TEMPLATE,
  DEFAULT_VISIBLE_SECTIONS,
  SECTION_KEYS,
  type SectionKey,
  type TemplateContent,
} from "@/lib/invitation";
import { translate, type Locale } from "@/lib/i18n";
import ColorField from "@/components/invitation/ColorField";
import SectionToggle from "@/components/invitation/SectionToggle";
import InvitationSheet, {
  type SectionChrome,
  type SectionState,
} from "@/components/invite/InvitationSheet";
import type { InvitationView, PublicGuest } from "@/lib/invitation-public";
import { DEFAULT_MUSIC_GENRES } from "@/lib/music";
import { normalizeSavedColors } from "@/lib/color";

interface TemplateEditorProps {
  initialContent: TemplateContent;
  initialVersion: number;
  initialBankAccount: string;
  /** The couple's saved custom colours (Wedding.savedColors) for the colour picker. */
  initialSavedColors?: string[];
  initialCoupleNameA?: string;
  initialCoupleNameB?: string;
  /** Venue lives on the Wedding profile, not the template — shown read-only. */
  initialVenue?: string;
  locale: Locale;
  /** Template being edited (null = no template saved yet). */
  templateId: string | null;
  templateName: string;
  templates: Array<{
    id: string;
    name: string;
    version: number;
    invitationCount: number;
  }>;
}

interface DraftState {
  message: string;
  date: string;
  time: string;
  dressCode: string;
  primary: string;
  accent: string;
  background: string;
  text: string;
  bankAccount: string;
  bankHelp: string;
  imageUrl: string | null;
  schedule: string;
  directions: string;
  mapUrl: string;
  accommodation: string;
  sections: SectionKey[];
}

function toDraft(content: TemplateContent, bankAccount: string): DraftState {
  return {
    message: content.message ?? "",
    date: content.date ?? "",
    time: content.time ?? "",
    dressCode: content.dressCode ?? "",
    primary: content.colors?.primary ?? DEFAULT_TEMPLATE.colors.primary,
    accent: content.colors?.accent ?? DEFAULT_TEMPLATE.colors.accent,
    background: content.colors?.background ?? DEFAULT_TEMPLATE.colors.background,
    text: content.colors?.text ?? DEFAULT_TEMPLATE.colors.text,
    bankAccount: bankAccount ?? "",
    bankHelp: content.bankHelp ?? "",
    imageUrl: content.imageUrl ?? null,
    schedule: content.schedule ?? "",
    directions: content.directions ?? "",
    mapUrl: content.mapUrl ?? "",
    accommodation: content.accommodation ?? "",
    // Legacy templates store an empty list (= "show everything"). Show the new
    // default (all except accommodation) so the first save pins an explicit
    // whitelist.
    sections:
      content.sections.length > 0
        ? content.sections.filter((s): s is SectionKey =>
            (SECTION_KEYS as readonly string[]).includes(s)
          )
        : [...DEFAULT_VISIBLE_SECTIONS],
  };
}

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200";
const labelCls = "mb-1 block text-sm font-medium text-slate-700";

export default function TemplateEditor({
  initialContent,
  initialVersion,
  initialBankAccount,
  initialSavedColors = [],
  initialCoupleNameA = "",
  initialCoupleNameB = "",
  initialVenue = "",
  locale,
  templateId,
  templateName,
  templates,
}: TemplateEditorProps) {
  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  // Editable name of the template being edited; sent on save (the API
  // already renames on publish) and refreshed into the switcher afterwards.
  const [name, setName] = useState(templateName);
  const [switchError, setSwitchError] = useState("");
  const [draft, setDraft] = useState<DraftState>(() =>
    toDraft(initialContent, initialBankAccount)
  );
  const [version, setVersion] = useState(initialVersion);
  // Saved custom colours live on the Wedding, shared by both colour fields;
  // seeded from the server list and kept in sync via /api/wedding/colors.
  const [savedColors, setSavedColors] = useState<string[]>(() =>
    normalizeSavedColors(initialSavedColors)
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const set = (key: keyof Omit<DraftState, "sections">, value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));

  async function persistSavedColors(next: string[]) {
    const previous = savedColors;
    setSavedColors(next);
    try {
      const res = await fetch("/api/wedding/colors", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ savedColors: next }),
      });
      if (!res.ok) throw new Error("save failed");
      const data = await res.json();
      if (Array.isArray(data?.savedColors)) {
        setSavedColors(normalizeSavedColors(data.savedColors));
      }
    } catch {
      // The palette is a convenience, not the template: revert silently
      // rather than failing the whole editor over it.
      setSavedColors(previous);
    }
  }

  function saveCustomColor(hex: string) {
    const color = normalizeSavedColors([hex])[0];
    if (!color || savedColors.includes(color)) return;
    void persistSavedColors(normalizeSavedColors([...savedColors, color]));
  }

  function removeSavedColor(hex: string) {
    void persistSavedColors(savedColors.filter((c) => c !== hex));
  }

  function goToTemplate(id: string) {
    router.push(`/invitacion?template=${encodeURIComponent(id)}`);
  }

  async function createTemplate() {
    setSwitchError("");
    const res = await fetch("/api/invitation-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName }),
    });
    if (!res.ok) {
      setSwitchError(t("tpl.errTemplateName"));
      return;
    }
    const data = await res.json();
    setCreating(false);
    setNewName("");
    goToTemplate(data.template.id);
  }

  const toggleSection = (key: SectionKey) =>
    setDraft((d) => {
      const on = d.sections.includes(key);
      // Never let the whitelist reach zero: an empty list means "show
      // everything" on the public page, so the last switch stays on.
      if (on && d.sections.length === 1) return d;
      return {
        ...d,
        sections: on
          ? d.sections.filter((s) => s !== key)
          : [...d.sections, key],
      };
    });

  /** Human label of each section, for its switch. */
  const SECTION_LABEL: Record<SectionKey, string> = {
    message: "tpl.section.message",
    countdown: "tpl.section.countdown",
    details: "tpl.section.details",
    dressCode: "tpl.section.dressCode",
    schedule: "tpl.section.schedule",
    directions: "tpl.section.directions",
    accommodation: "tpl.section.accommodation",
    bank: "tpl.section.bank",
    rsvp: "tpl.section.rsvp",
    accommodationQuestion: "tpl.section.accommodationQuestion",
  };

  /**
   * Each section keeps its own header and its own switch, drawn by the shared
   * invitation renderer: it calls this for every section, so a switch can never
   * vanish together with the section it hides.
   */
  const previewChrome: SectionChrome = (
    key: SectionKey,
    body: ReactNode,
    state: SectionState
  ) => {
    const title = t(SECTION_LABEL[key]);
    const on = draft.sections.includes(key);
    return (
      <div className="border-t border-[#E4DDD3] pt-3 first:border-t-0 first:pt-0">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#8B8176]">
            {title}
          </span>
          <SectionToggle label={title} enabled={on} onChange={() => toggleSection(key)} />
        </div>
        {state === "shown" ? (
          body
        ) : (
          <p className="text-center text-xs italic text-[#A79A8B]">
            {key === "accommodationQuestion"
              ? t("inv.accommodationQuestion")
              : state === "hidden"
                ? t("tpl.sectionHidden")
                : t("tpl.sectionEmpty")}
          </p>
        )}
      </div>
    );
  };

  // The preview renders through the real invitation component, so it needs the
  // same view shape the guest page gets — with one stand-in guest.
  const previewGuest: PublicGuest = {
    id: "preview-guest",
    fullName: t("tpl.previewGuest"),
    alias: null,
    isChild: false,
    allergies: ["gluten"],
    musicPrefs: ["pop"],
    plusOneAllowed: true,
    plusOneName: null,
    rsvpStatus: "confirmed",
    needsAccommodation: null,
  };

  const previewView: InvitationView = {
    token: "preview",
    wedding: { coupleNameA: initialCoupleNameA, coupleNameB: initialCoupleNameB },
    content: {
      ...DEFAULT_TEMPLATE,
      ...draft,
      sections: draft.sections,
      colors: { primary: draft.primary, accent: draft.accent, background: draft.background, text: draft.text },
      venue: initialVenue || DEFAULT_TEMPLATE.venue,
      titleA: initialCoupleNameA,
      titleB: initialCoupleNameB,
    },
    invitees: [previewGuest],
    greeting: "",
    bankAccount: draft.bankAccount || null,
    inline: { imageUrl: draft.imageUrl },
    musicGenres: [...DEFAULT_MUSIC_GENRES],
  };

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
    setMessage(null);
    try {
      const url = await uploadImage(file);
      setDraft((d) => ({ ...d, imageUrl: url }));
    } catch {
      setMessage({ type: "error", text: t("tpl.errSave") });
    } finally {
      setUploading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/invitation-template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: templateId ?? undefined,
          name: name.trim() || undefined,
          content: {
            message: draft.message,
            date: draft.date,
            time: draft.time,
            dressCode: draft.dressCode,
            schedule: draft.schedule,
            directions: draft.directions,
            mapUrl: draft.mapUrl,
            accommodation: draft.accommodation,
            bankHelp: draft.bankHelp,
            sections: draft.sections,
            colors: { primary: draft.primary, accent: draft.accent, background: draft.background, text: draft.text },
            imageUrl: draft.imageUrl,
          },
          bankAccount: draft.bankAccount,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        const detail =
          data?.error === "template name taken"
            ? t("tpl.errTemplateName")
            : data?.error === "invalid input"
              ? t("tpl.errFields")
              : t("tpl.errSave");
        throw new Error(detail);
      }
      const data = await res.json();
      setVersion(data.template?.version ?? version);
      if (data.template?.name) {
        const renamed = data.template.name !== name.trim();
        setName(data.template.name);
        // Refresh so the switcher dropdown shows the new name.
        if (renamed) router.refresh();
      }
      setMessage({
        type: "success",
        text: t("tpl.okSaved", { n: data.template?.version }),
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : t("tpl.errGeneric"),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* ---- Editor ---- */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            {t("tpl.editTitle")}
          </h2>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            {t("tpl.version", { n: version })}
          </span>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2">
          <label className="text-xs font-medium text-slate-600" htmlFor="template-switch">
            {t("tpl.templateLabel")}
          </label>
          <select
            id="template-switch"
            value={templateId ?? ""}
            onChange={(e) => goToTemplate(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · v{item.version}
              </option>
            ))}
            {templateId === null && <option value="">{templateName}</option>}
          </select>
          <label className="sr-only" htmlFor="template-name">
            {t("tpl.templateNameLabel")}
          </label>
          <input
            id="template-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder={t("tpl.templateNamePlaceholder")}
            className="w-44 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
          />
          {templateId && (
            <span className="text-[11px] text-slate-500">
              {t("tpl.usedBy", {
                n:
                  templates.find((item) => item.id === templateId)
                    ?.invitationCount ?? 0,
              })}
            </span>
          )}
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="ml-auto text-xs font-medium text-indigo-600 hover:underline"
          >
            {t("tpl.newTemplate")}
          </button>
        </div>
        {creating && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("tpl.templateNamePlaceholder")}
              className="w-48 rounded-md border border-slate-300 px-2 py-1 text-sm"
            />
            <button
              type="button"
              onClick={createTemplate}
              className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white"
            >
              {t("tpl.create")}
            </button>
            {switchError && <span className="text-xs text-rose-600">{switchError}</span>}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className={labelCls} htmlFor="message">
              {t("tpl.messageLabel")}
            </label>
            <textarea
              id="message"
              className={inputCls}
              rows={4}
              value={draft.message}
              onChange={(e) => set("message", e.target.value)}
            />
          </div>

          <div>
            <span className="mb-2 block text-sm font-medium text-slate-700">
              {t("tpl.section.details")}
            </span>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls} htmlFor="date">
                  {t("tpl.dateLabel")}
                </label>
                <input
                  id="date"
                  type="date"
                  className={inputCls}
                  value={draft.date}
                  onChange={(e) => set("date", e.target.value)}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="time">
                  {t("tpl.timeLabel")}
                </label>
                <input
                  id="time"
                  type="time"
                  className={inputCls}
                  value={draft.time}
                  onChange={(e) => set("time", e.target.value)}
                />
              </div>
            </div>
            <div className="mt-3">
              <label className={labelCls} htmlFor="dressCode">
                {t("tpl.dressCodeLabel")}
              </label>
              <input
                id="dressCode"
                className={inputCls}
                value={draft.dressCode}
                onChange={(e) => set("dressCode", e.target.value)}
                placeholder="Etiqueta informal"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className={labelCls} htmlFor="schedule">
                {t("tpl.scheduleLabel")}
              </label>
              <textarea id="schedule" className={inputCls} rows={3} value={draft.schedule} onChange={(e) => set("schedule", e.target.value)} placeholder={"16:00 · Ceremonia\n18:00 · Cóctel\n20:00 · Cena"} />
            </div>
            <div className="sm:col-span-1">
              <label className={labelCls} htmlFor="directions">
                {t("tpl.directionsLabel")}
              </label>
              <textarea id="directions" className={inputCls} rows={3} value={draft.directions} onChange={(e) => set("directions", e.target.value)} placeholder="Carretera M-... / mapa" />
              <input
                className={`mt-2 ${inputCls}`}
                value={draft.mapUrl}
                onChange={(e) => set("mapUrl", e.target.value)}
                placeholder={t("tpl.mapUrlPlaceholder")}
                aria-label={t("tpl.mapUrlLabel")}
              />
              <span className="mt-1 block text-xs text-slate-500">{t("tpl.mapUrlHelp")}</span>
            </div>
            <div className="sm:col-span-1">
              <label className={labelCls} htmlFor="accommodation">
                {t("tpl.accommodationLabel")}
              </label>
              <textarea id="accommodation" className={inputCls} rows={3} value={draft.accommodation} onChange={(e) => set("accommodation", e.target.value)} placeholder="Hoteles cercanos y código" />
            </div>
          </div>

          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">
              {t("invman.image")}
            </span>
            <div className="flex items-center gap-3">
              {draft.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={draft.imageUrl}
                  alt={t("invman.image")}
                  className="h-14 w-20 rounded-lg object-cover"
                />
              )}
              <label className="tap-min inline-block cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                {uploading
                  ? t("guest.uploading")
                  : draft.imageUrl
                    ? t("invman.changeImage")
                    : t("invman.uploadImage")}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={handleImage}
                />
              </label>
              {draft.imageUrl && (
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, imageUrl: null }))}
                  className="tap-min rounded-lg px-2 py-1 text-sm text-rose-600 hover:bg-rose-50"
                >
                  ✕ {t("invman.removeImage")}
                </button>
              )}
            </div>
          </div>

          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">
              {t("tpl.colorsLabel")}
            </span>
            <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
              <ColorField
                label={t("tpl.primaryLabel")}
                value={draft.primary}
                onChange={(hex) => set("primary", hex)}
                hexLabel={t("tpl.hexLabel")}
                rgbLabel={t("tpl.rgbLabel")}
                suggestionsLabel={t("tpl.colorSuggestions")}
                customLabel={t("tpl.colorCustom")}
                hueLabel={t("tpl.hueLabel")}
                saturationLabel={t("tpl.saturationLabel")}
                valueLabel={t("tpl.valueLabel")}
                savedColors={savedColors}
                onSaveColor={saveCustomColor}
                onRemoveSavedColor={removeSavedColor}
                savedColorsLabel={t("tpl.savedColorsLabel")}
                saveColorLabel={t("tpl.saveColorLabel")}
                colorSavedLabel={t("tpl.colorSavedLabel")}
                removeSavedColorLabel={t("tpl.removeSavedColorLabel")}
              />
              <ColorField
                label={t("tpl.accentLabel")}
                value={draft.accent}
                onChange={(hex) => set("accent", hex)}
                hexLabel={t("tpl.hexLabel")}
                rgbLabel={t("tpl.rgbLabel")}
                suggestionsLabel={t("tpl.colorSuggestions")}
                customLabel={t("tpl.colorCustom")}
                hueLabel={t("tpl.hueLabel")}
                saturationLabel={t("tpl.saturationLabel")}
                valueLabel={t("tpl.valueLabel")}
                savedColors={savedColors}
                onSaveColor={saveCustomColor}
                onRemoveSavedColor={removeSavedColor}
                savedColorsLabel={t("tpl.savedColorsLabel")}
                saveColorLabel={t("tpl.saveColorLabel")}
                colorSavedLabel={t("tpl.colorSavedLabel")}
                removeSavedColorLabel={t("tpl.removeSavedColorLabel")}
              />              <ColorField
                label={t("tpl.backgroundLabel")}
                value={draft.background}
                onChange={(hex) => set("background", hex)}
                hexLabel={t("tpl.hexLabel")}
                rgbLabel={t("tpl.rgbLabel")}
                suggestionsLabel={t("tpl.colorSuggestions")}
                customLabel={t("tpl.colorCustom")}
                hueLabel={t("tpl.hueLabel")}
                saturationLabel={t("tpl.saturationLabel")}
                valueLabel={t("tpl.valueLabel")}
                savedColors={savedColors}
                onSaveColor={saveCustomColor}
                onRemoveSavedColor={removeSavedColor}
                savedColorsLabel={t("tpl.savedColorsLabel")}
                saveColorLabel={t("tpl.saveColorLabel")}
                colorSavedLabel={t("tpl.colorSavedLabel")}
                removeSavedColorLabel={t("tpl.removeSavedColorLabel")}
              />
              <ColorField
                label={t("tpl.textLabel")}
                value={draft.text}
                onChange={(hex) => set("text", hex)}
                hexLabel={t("tpl.hexLabel")}
                rgbLabel={t("tpl.rgbLabel")}
                suggestionsLabel={t("tpl.colorSuggestions")}
                customLabel={t("tpl.colorCustom")}
                hueLabel={t("tpl.hueLabel")}
                saturationLabel={t("tpl.saturationLabel")}
                valueLabel={t("tpl.valueLabel")}
                savedColors={savedColors}
                onSaveColor={saveCustomColor}
                onRemoveSavedColor={removeSavedColor}
                savedColorsLabel={t("tpl.savedColorsLabel")}
                saveColorLabel={t("tpl.saveColorLabel")}
                colorSavedLabel={t("tpl.colorSavedLabel")}
                removeSavedColorLabel={t("tpl.removeSavedColorLabel")}
              />

            </div>
          </div>

          <div>
            <label className={labelCls} htmlFor="bankAccount">
              {t("tpl.bankLabel")}
            </label>
            <input
              id="bankAccount"
              className={inputCls}
              value={draft.bankAccount}
              onChange={(e) => set("bankAccount", e.target.value)}
              placeholder="ES00 0000 0000 0000 0000 0000"
            />
            <p className="mt-1 text-xs text-slate-500">{t("tpl.bankHelp")}</p>
            <label className={`${labelCls} mt-3`} htmlFor="bankHelp">
              {t("tpl.bankHelpTextLabel")}
            </label>
            <textarea
              id="bankHelp"
              className={inputCls}
              rows={2}
              value={draft.bankHelp}
              onChange={(e) => set("bankHelp", e.target.value)}
              placeholder={t("inv.bankHelp")}
            />
          </div>
        </div>

        {message && (
          <div
            role="status"
            aria-live="polite"
            className={`mt-4 rounded-lg px-4 py-3 text-sm ${
              message.type === "success"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-red-50 text-red-700"
            }`}
          >
            {message.text}
          </div>
        )}

        <div className="mt-5 flex items-center gap-3">
          <button
            onClick={handleSave}
            disabled={saving || draft.sections.length === 0}
            className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? t("common.saving") : t("tpl.savePublish")}
          </button>
        </div>
      </section>

      {/* ---- Live preview: the guest page's own renderer, not a copy ---- */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">{t("tpl.preview")}</h2>
          <span className="text-xs text-slate-500">{t("tpl.sectionsHint")}</span>
        </div>
        <div className="mx-auto max-w-md">
          <InvitationSheet view={previewView} locale={locale} chrome={previewChrome} />
        </div>
      </section>
    </div>
  );
}
