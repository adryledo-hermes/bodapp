"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_TEMPLATE,
  DEFAULT_VISIBLE_SECTIONS,
  SECTION_KEYS,
  isSectionVisible,
  type SectionKey,
  type TemplateContent,
} from "@/lib/invitation";
import { translate, type Locale } from "@/lib/i18n";
import ColorField from "@/components/invitation/ColorField";
import SectionToggle from "@/components/invitation/SectionToggle";

interface TemplateEditorProps {
  initialContent: TemplateContent;
  initialVersion: number;
  initialBankAccount: string;
  initialCoupleNameA?: string;
  initialCoupleNameB?: string;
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
  bankAccount: string;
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
    bankAccount: bankAccount ?? "",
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
  initialCoupleNameA = "",
  initialCoupleNameB = "",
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
  const [switchError, setSwitchError] = useState("");
  const [draft, setDraft] = useState<DraftState>(() =>
    toDraft(initialContent, initialBankAccount)
  );
  const [version, setVersion] = useState(initialVersion);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const set = (key: keyof Omit<DraftState, "sections">, value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));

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
    setDraft((d) => ({
      ...d,
      sections: d.sections.includes(key)
        ? d.sections.filter((s) => s !== key)
        : [...d.sections, key],
    }));

  // Countdown shown under the names in the public invitation, mirrored here so
  // its switch has something to act on.
  const countdown = useMemo(() => {
    if (!draft.date) return null;
    const target = new Date(`${draft.date}T${draft.time || "00:00"}:00`);
    const diff = target.getTime() - Date.now();
    if (!Number.isFinite(diff) || diff <= 0) return null;
    const minutes = Math.floor(diff / 60000);
    return {
      days: Math.floor(minutes / 1440),
      hours: Math.floor((minutes % 1440) / 60),
      minutes: minutes % 60,
    };
  }, [draft.date, draft.time]);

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
          content: {
            message: draft.message,
            date: draft.date,
            time: draft.time,
            dressCode: draft.dressCode,
            schedule: draft.schedule,
            directions: draft.directions,
            mapUrl: draft.mapUrl,
            accommodation: draft.accommodation,
            sections: draft.sections,
            colors: { primary: draft.primary, accent: draft.accent },
            imageUrl: draft.imageUrl,
          },
          bankAccount: draft.bankAccount,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        const detail =
          data?.error === "invalid input"
            ? t("tpl.errFields")
            : t("tpl.errSave");
        throw new Error(detail);
      }
      const data = await res.json();
      setVersion(data.template?.version ?? version);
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
            <div className="mb-1 flex items-center justify-between gap-3">
              <label className="text-sm font-medium text-slate-700" htmlFor="message">
                {t("tpl.messageLabel")}
              </label>
              <SectionToggle
                label={t("tpl.section.message")}
                enabled={draft.sections.includes("message")}
                onChange={() => toggleSection("message")}
              />
            </div>
            <textarea
              id="message"
              className={inputCls}
              rows={4}
              value={draft.message}
              onChange={(e) => set("message", e.target.value)}
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-700">
                {t("tpl.section.details")}
              </span>
              <SectionToggle
                label={t("tpl.section.details")}
                enabled={draft.sections.includes("details")}
                onChange={() => toggleSection("details")}
              />
            </div>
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
              <div className="mb-1 flex items-center justify-between gap-3">
                <label className="text-sm font-medium text-slate-700" htmlFor="dressCode">
                  {t("tpl.dressCodeLabel")}
                </label>
                <SectionToggle
                  label={t("tpl.section.dressCode")}
                  enabled={draft.sections.includes("dressCode")}
                  onChange={() => toggleSection("dressCode")}
                />
              </div>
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
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-sm font-medium text-slate-700" htmlFor="schedule">
                  {t("tpl.scheduleLabel")}
                </label>
                <SectionToggle
                  label={t("tpl.section.schedule")}
                  enabled={draft.sections.includes("schedule")}
                  onChange={() => toggleSection("schedule")}
                />
              </div>
              <textarea id="schedule" className={inputCls} rows={3} value={draft.schedule} onChange={(e) => set("schedule", e.target.value)} placeholder={"16:00 · Ceremonia\n18:00 · Cóctel\n20:00 · Cena"} />
            </div>
            <div className="sm:col-span-1">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-sm font-medium text-slate-700" htmlFor="directions">
                  {t("tpl.directionsLabel")}
                </label>
                <SectionToggle
                  label={t("tpl.section.directions")}
                  enabled={draft.sections.includes("directions")}
                  onChange={() => toggleSection("directions")}
                />
              </div>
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
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-sm font-medium text-slate-700" htmlFor="accommodation">
                  {t("tpl.accommodationLabel")}
                </label>
                <SectionToggle
                  label={t("tpl.section.accommodation")}
                  enabled={draft.sections.includes("accommodation")}
                  onChange={() => toggleSection("accommodation")}
                />
              </div>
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
              />
              <ColorField
                label={t("tpl.accentLabel")}
                value={draft.accent}
                onChange={(hex) => set("accent", hex)}
                hexLabel={t("tpl.hexLabel")}
                rgbLabel={t("tpl.rgbLabel")}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-3">
              <label className="text-sm font-medium text-slate-700" htmlFor="bankAccount">
                {t("tpl.bankLabel")}
              </label>
              <SectionToggle
                label={t("tpl.section.bank")}
                enabled={draft.sections.includes("bank")}
                onChange={() => toggleSection("bank")}
              />
            </div>
            <input
              id="bankAccount"
              className={inputCls}
              value={draft.bankAccount}
              onChange={(e) => set("bankAccount", e.target.value)}
              placeholder="ES00 0000 0000 0000 0000 0000"
            />
            <p className="mt-1 text-xs text-slate-500">{t("tpl.bankHelp")}</p>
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

      {/* ---- Live preview — mirrors the real guest invitation ---- */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">{t("tpl.preview")}</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">
              {t("tpl.section.countdown")}
            </span>
            <SectionToggle
              label={t("tpl.section.countdown")}
              enabled={draft.sections.includes("countdown")}
              onChange={() => toggleSection("countdown")}
            />
          </div>
        </div>
        {draft.sections.length === 0 && (
          <p className="mb-3 text-xs text-rose-600">{t("tpl.sectionsEmpty")}</p>
        )}
        <div className="mx-auto max-w-md overflow-hidden rounded-[2rem] border border-[#D8D1C7] bg-[#FCFAF6] shadow-[0_18px_60px_rgba(93,79,63,0.12)]">
          {draft.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={draft.imageUrl} alt={t("invman.image")} className="max-h-44 w-full object-cover" />
          )}
          <div className="px-8 py-10 text-center">
            <p className="text-[10px] uppercase tracking-[0.36em] text-[#7A6A5A]">{t("inv.invitation")}</p>
            <div className="mx-auto mt-4 h-px w-12 bg-[#7A6A5A]" />
            <h1 className="inv-serif mt-4 text-3xl font-normal italic tracking-wide text-[#403B36] sm:text-4xl">
              {[initialCoupleNameA, initialCoupleNameB].filter(Boolean).join(" & ") ||
                t("tpl.namesFromProfile")}
            </h1>
            {isSectionVisible(draft.sections, "message") && draft.message && (
              <p className="inv-serif mx-auto mt-4 max-w-sm text-base italic leading-relaxed text-[#5D554D]">
                {draft.message}
              </p>
            )}
            {isSectionVisible(draft.sections, "countdown") && countdown && (
              <div className="mt-5 flex items-start justify-center gap-5 text-[#5D554D]">
                {[
                  { value: countdown.days, label: t("inv.days") },
                  { value: countdown.hours, label: t("inv.hours") },
                  { value: countdown.minutes, label: t("inv.minutes") },
                ].map((unit) => (
                  <div key={unit.label}>
                    <strong className="inv-serif block text-3xl font-normal">
                      {unit.value}
                    </strong>
                    <span className="text-[10px] uppercase tracking-wider">
                      {unit.label}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isSectionVisible(draft.sections, "details") && (
          <div className="mx-6 grid gap-3 rounded-2xl bg-[#F3EFE8] p-5 text-center text-sm text-[#5D554D] sm:grid-cols-2">
            {draft.date ? <div><span className="font-semibold text-[#7A6A5A]">{t("inv.dateLabel")}: </span>{draft.date}</div> : null}
            {draft.time ? <div><span className="font-semibold text-[#7A6A5A]">{t("inv.timeLabel")}: </span>{draft.time}</div> : null}
            {isSectionVisible(draft.sections, "dressCode") && draft.dressCode ? <div className="sm:col-span-2"><span className="font-semibold text-[#7A6A5A]">{t("inv.dressCodeLabel")}: </span>{draft.dressCode}</div> : null}
          </div>
          )}

          {isSectionVisible(draft.sections, "schedule") && draft.schedule && (
            <div className="mx-6 border-t border-[#D8D1C7] px-0 pb-2 pt-5 text-center">
              <h2 className="inv-serif text-xl italic font-normal text-[#403B36]">{t("inv.scheduleTitle")}</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#5D554D]">{draft.schedule}</p>
            </div>
          )}

          {((isSectionVisible(draft.sections, "directions") && draft.directions) ||
            (isSectionVisible(draft.sections, "accommodation") && draft.accommodation)) && (
            <div className="mx-6 grid gap-3 pb-5 sm:grid-cols-2">
              {isSectionVisible(draft.sections, "directions") && draft.directions ? (
                <div className="rounded-2xl bg-[#F3EFE8] p-4 text-center">
                  <h2 className="inv-serif text-lg italic font-normal text-[#403B36]">{t("inv.directionsTitle")}</h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#5D554D]">{draft.directions}</p>
                </div>
              ) : null}
              {isSectionVisible(draft.sections, "accommodation") && draft.accommodation ? (
                <div className="rounded-2xl bg-[#F3EFE8] p-4 text-center">
                  <h2 className="inv-serif text-lg italic font-normal text-[#403B36]">{t("inv.accommodationTitle")}</h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#5D554D]">{draft.accommodation}</p>
                </div>
              ) : null}
            </div>
          )}

          {isSectionVisible(draft.sections, "bank") && draft.bankAccount && (
            <div className="mx-6 pb-6">
              <div className="rounded-2xl border border-[#D8D1C7] bg-white/80 p-4 text-center">
                <p className="text-sm font-semibold text-[#403B36]">{t("tpl.bankTransfer")}</p>
                <p className="mt-2 font-mono text-sm tracking-wide text-[#5D554D]">{draft.bankAccount}</p>
                <p className="mt-1 text-xs text-[#8B8176]">{t("tpl.bankHelp")}</p>
              </div>
            </div>
          )}

          {/* RSVP form — exactly what the guest answers, including the
              accommodation question. Non-interactive preview; its switch lives
              here because RSVP has no input fields of its own. */}
          <div className="mx-6 border-t border-[#D8D1C7] py-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[10px] uppercase tracking-[0.28em] text-[#8B8176]">
                {t("tpl.previewRsvp")}
              </p>
              <SectionToggle
                label={t("tpl.section.rsvp")}
                enabled={draft.sections.includes("rsvp")}
                onChange={() => toggleSection("rsvp")}
              />
            </div>
            {isSectionVisible(draft.sections, "rsvp") && (
              <div className="mt-3 rounded-xl bg-white p-3 shadow-[0_1px_3px_rgba(0,0,0,0.06)]" aria-hidden="true">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#403B36]">{t("tpl.previewGuest")}</p>
                  <div className="flex gap-1">
                    <span
                      className="rounded-md px-2 py-1 text-[10px] font-medium text-white"
                      style={{ backgroundColor: draft.primary }}
                    >
                      {t("inv.optConfirmed")}
                    </span>
                    <span className="rounded-md border border-[#D8D1C7] px-2 py-1 text-[10px] text-[#5D554D]">
                      {t("inv.optDeclined")}
                    </span>
                  </div>
                </div>
                <div className="mt-3 border-t border-[#EDE7DD] pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium text-[#5D554D]">
                      {t("inv.accommodationQuestion")}
                    </p>
                    <SectionToggle
                      label={t("tpl.section.accommodationQuestion")}
                      enabled={draft.sections.includes("accommodationQuestion")}
                      onChange={() => toggleSection("accommodationQuestion")}
                    />
                  </div>
                  {isSectionVisible(draft.sections, "accommodationQuestion") && (
                  <div className="mt-1.5 flex gap-1">
                    <span
                      className="rounded-md px-2 py-1 text-[10px] font-medium text-white"
                      style={{ backgroundColor: draft.primary }}
                    >
                      {t("inv.accommodationYes")}
                    </span>
                    <span className="rounded-md border border-[#D8D1C7] px-2 py-1 text-[10px] text-[#5D554D]">
                      {t("inv.accommodationNo")}
                    </span>
                  </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
