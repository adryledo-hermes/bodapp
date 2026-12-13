"use client";

import { useRef, useState } from "react";
import { translate, type Locale } from "@/lib/i18n";

interface Summary {
  guests: number;
  tables: number;
  tasks: number;
  invitations: number;
  templates: number;
  decorations: number;
  photos: number;
}

interface BackupFile {
  kind: string;
  version: number;
  exportedAt: string;
  guests?: unknown[];
  tables?: unknown[];
  tasks?: unknown[];
  invitations?: unknown[];
  invitationTemplates?: unknown[];
  decorations?: unknown[];
  photos?: unknown[];
}

const BACKUP_KIND = "bodapp-backup";
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;

/** Counts of a parsed file, mirroring summarizeBackup() on the server. */
function summarize(file: BackupFile): Summary {
  const n = (v: unknown[] | undefined) => (Array.isArray(v) ? v.length : 0);
  return {
    guests: n(file.guests),
    tables: n(file.tables),
    tasks: n(file.tasks),
    invitations: n(file.invitations),
    templates: n(file.invitationTemplates),
    decorations: n(file.decorations),
    photos: n(file.photos),
  };
}

/**
 * Export / restore of a couple's own data, from Perfil.
 *
 * Always rendered — no flag, no env var, nothing to enable — because its whole
 * reason to exist is the day the server-side backup pipeline is the thing
 * that broke. The restore path is deliberately two-step: pick the file, then
 * type the confirmation word; the file alone can never trigger a wipe.
 */
export default function BackupSection({ locale }: { locale: Locale }) {
  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);

  const [downloading, setDownloading] = useState(false);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  const fileInput = useRef<HTMLInputElement | null>(null);
  const [picked, setPicked] = useState<{ file: BackupFile; name: string } | null>(null);
  const [confirmWord, setConfirmWord] = useState("");
  const [restoring, setRestoring] = useState(false);
  const [restoreErr, setRestoreErr] = useState<string | null>(null);
  const [restored, setRestored] = useState<Summary | null>(null);

  async function handleDownload() {
    setDownloading(true);
    setDownloadErr(null);
    try {
      const res = await fetch("/api/backup");
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const name = match?.[1] ?? "bodapp-backup.json";

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Give the browser a tick to start the download before revoking.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadErr(t("profile.backupDownloadError"));
    } finally {
      setDownloading(false);
    }
  }

  async function handleFile(file: File | undefined) {
    setRestoreErr(null);
    setRestored(null);
    setConfirmWord("");
    setPicked(null);
    if (!file) return;

    if (file.size > MAX_BACKUP_BYTES) {
      setRestoreErr(t("profile.backupFileTooLarge"));
      return;
    }
    try {
      const parsed = JSON.parse(await file.text()) as BackupFile;
      if (
        parsed?.kind !== BACKUP_KIND ||
        typeof parsed.version !== "number" ||
        parsed.version > 1
      ) {
        setRestoreErr(t("profile.backupInvalidFile"));
        return;
      }
      setPicked({ file: parsed, name: file.name });
    } catch {
      setRestoreErr(t("profile.backupInvalidFile"));
    }
  }

  async function handleRestore() {
    if (!picked) return;
    setRestoring(true);
    setRestoreErr(null);
    try {
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "REPLACE", backup: picked.file }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { restored: Summary };
      setRestored(data.restored);
      setPicked(null);
      setConfirmWord("");
      if (fileInput.current) fileInput.current.value = "";
    } catch {
      setRestoreErr(t("profile.backupRestoreError"));
    } finally {
      setRestoring(false);
    }
  }

  const word = t("profile.backupConfirmWord");
  const wordOk = confirmWord.trim().toUpperCase() === word.toUpperCase();
  const preview = picked ? summarize(picked.file) : null;

  return (
    <section className="mt-10 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-slate-900">{t("profile.backupTitle")}</h2>
      <p className="mt-1 text-sm leading-relaxed text-slate-600">{t("profile.backupBody")}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">{t("profile.backupNote")}</p>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <button
          onClick={handleDownload}
          disabled={downloading}
          className="tap-min rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {downloading ? t("profile.backupDownloading") : t("profile.backupDownload")}
        </button>
        {picked && (
          <span className="text-xs text-slate-500">
            {t("profile.backupSelected", { name: picked.name })}
          </span>
        )}
      </div>
      {downloadErr && <p className="mt-2 text-sm text-red-600">{downloadErr}</p>}

      <div className="mt-6 border-t border-slate-200 pt-4">
        <h3 className="text-sm font-medium text-slate-800">{t("profile.backupRestoreTitle")}</h3>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">
          {t("profile.backupRestoreBody")}
        </p>

        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          onChange={(e) => handleFile(e.target.files?.[0])}
          className="mt-3 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
        />

        {preview && (
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <p className="font-medium text-slate-700">
              {t("profile.backupPreview", { date: picked?.file.exportedAt.slice(0, 10) ?? "" })}
            </p>
            <p className="mt-1">
              {t("profile.backupSummary", {
                guests: preview.guests,
                tables: preview.tables,
                tasks: preview.tasks,
                invitations: preview.invitations,
                templates: preview.templates,
              })}
            </p>
          </div>
        )}

        {preview && (
          <div className="mt-3">
            <label className="block text-sm text-slate-700">
              {t("profile.backupConfirmLabel", { word })}
              <input
                value={confirmWord}
                onChange={(e) => setConfirmWord(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none sm:max-w-xs"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <button
              onClick={handleRestore}
              disabled={!wordOk || restoring}
              className="tap-min mt-3 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-40"
            >
              {restoring ? t("profile.backupRestoring") : t("profile.backupRestoreButton")}
            </button>
          </div>
        )}

        {restoreErr && <p className="mt-2 text-sm text-red-600">{restoreErr}</p>}
        {restored && (
          <p className="mt-2 text-sm text-green-700">
            {t("profile.backupRestoreOk", {
              guests: restored.guests,
              tables: restored.tables,
              tasks: restored.tasks,
              invitations: restored.invitations,
            })}
          </p>
        )}
      </div>
    </section>
  );
}
