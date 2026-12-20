"use client";

/**
 * The couple's music genre list — the chips guests see on their invitation and
 * the rows the Guests panel counts. Empty = the app's defaults.
 */
import { useEffect, useState } from "react";
import { translate, type Locale } from "@/lib/i18n";

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none";

export default function MusicGenresSection({ locale }: { locale: Locale }) {
  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);

  const [genres, setGenres] = useState<string[]>([]);
  // Picks per genre from the server, so deleting an in-use genre warns first.
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [configured, setConfigured] = useState(false);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/wedding/music")
      .then((r) => r.json())
      .then((data: { musicGenres: string[]; configured: boolean; usage?: Record<string, number> }) => {
        setGenres(data.musicGenres ?? []);
        setConfigured(data.configured);
        setUsage(data.usage ?? {});
        setLoading(false);
      })
      .catch(() => {
        setMsg({ kind: "error", text: t("common.error") });
        setLoading(false);
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function addGenre() {
    const name = draft.trim().replace(/\s+/g, " ");
    if (!name) return;
    if (genres.some((g) => g.toLowerCase() === name.toLowerCase())) {
      setDraft("");
      return;
    }
    setGenres((prev) => [...prev, name]);
    setDraft("");
  }

  /** Picks on a genre (case-insensitive on the stored spelling). */
  function picksOf(genre: string): number {
    const hit = Object.entries(usage).find(
      ([name]) => name.toLowerCase() === genre.toLowerCase()
    );
    return hit ? hit[1] : 0;
  }

  function removeGenre(genre: string) {
    const count = picksOf(genre);
    if (
      count > 0 &&
      !window.confirm(t("perfil.music.removeUsedConfirm", { name: genre, count }))
    ) {
      return;
    }
    setGenres((prev) => prev.filter((x) => x !== genre));
  }

  function resetGenres() {
    const inUse = genres.filter((g) => picksOf(g) > 0).length;
    if (
      inUse > 0 &&
      !window.confirm(t("perfil.music.resetUsedConfirm", { count: inUse }))
    ) {
      return;
    }
    void save([]);
  }

  async function save(next: string[] = genres) {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/wedding/music", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ musicGenres: next }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error();
      if (data?.musicGenres) setGenres(data.musicGenres);
      if (data?.usage) setUsage(data.usage);
      setConfigured(!!data?.configured);
      setMsg({ kind: "success", text: t("perfil.music.saved") });
    } catch {
      setMsg({ kind: "error", text: t("common.error") });
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-slate-500">{t("common.loading")}</p>;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-slate-900">{t("perfil.music.title")}</h2>
      <p className="mt-1 text-sm text-slate-500">{t("perfil.music.subtitle")}</p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {genres.map((g) => (
          <span
            key={g}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
          >
            {g}
            <button
              type="button"
              onClick={() => removeGenre(g)}
              aria-label={t("perfil.music.remove", { name: g })}
              className="text-slate-400 transition hover:text-rose-600"
            >
              ×
            </button>
          </span>
        ))}
        {genres.length === 0 && (
          <p className="text-xs italic text-slate-400">{t("perfil.music.empty")}</p>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          className={inputCls}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addGenre();
            }
          }}
          placeholder={t("perfil.music.addPlaceholder")}
          aria-label={t("perfil.music.add")}
          maxLength={40}
        />
        <button
          type="button"
          onClick={addGenre}
          className="tap-min shrink-0 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          {t("perfil.music.add")}
        </button>
      </div>

      <p className="mt-3 text-xs text-slate-500">
        {configured ? t("perfil.music.hintCustom") : t("perfil.music.hintDefault")}
      </p>

      {msg && (
        <p className={`mt-2 text-sm ${msg.kind === "success" ? "text-green-700" : "text-red-600"}`}>
          {msg.text}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => save()}
          disabled={saving}
          className="tap-min rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {saving ? t("common.saving") : t("common.save")}
        </button>
        {configured && (
          <button
            type="button"
            onClick={resetGenres}
            disabled={saving}
            className="tap-min rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            {t("perfil.music.reset")}
          </button>
        )}
      </div>
    </section>
  );
}
