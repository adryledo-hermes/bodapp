"use client";

/**
 * The "Send invitation" control shared by the manager card and the detail
 * editor. One reachable number → the wa.me deep link straight away. Several
 * numbers → clicking the button opens a recipient picker (one row per
 * distinct number: invitation name + phone) and each row sends to that
 * person; the couple can reopen it to send to another. Guests sharing a
 * number collapse to one row (`sendRecipients`).
 */
import { useState } from "react";
import { translate, type Locale } from "@/lib/i18n";
import { buildInvitationUrl } from "@/lib/qr";
import { ensureInternational } from "@/lib/phone-prefix";
import { sendRecipients } from "@/lib/invitations";

export interface SendInvitationButtonProps {
  guests: Array<{ id: string; fullName: string; phone: string | null }>;
  invitationId: string;
  slug: string;
  baseUrl: string;
  locale: Locale;
  /** Fallback href (the public invitation URL) when no wa.me link can be
   *  built — the QR image in the detail editor. */
  fallbackHref?: string;
  buttonClassName?: string;
  /** Label for the single-recipient link (defaults to "Send invitation"). */
  label?: string;
}

const DEFAULT_BUTTON_CLASS =
  "mt-4 inline-flex justify-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700";

export default function SendInvitationButton({
  guests,
  invitationId,
  slug,
  baseUrl,
  locale,
  fallbackHref,
  buttonClassName = DEFAULT_BUTTON_CLASS,
  label,
}: SendInvitationButtonProps) {
  const [picking, setPicking] = useState(false);
  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);
  const recipients = sendRecipients(guests);
  const url = slug ? buildInvitationUrl({ baseUrl, slug, invitationId }) : null;

  function whatsappLink(phone: string): string | null {
    if (!url) return null;
    const e164 = ensureInternational(phone);
    if (!e164) return null;
    const text = t("invman.whatsappMessage", { url });
    // wa.me expects just the digits (no leading "+").
    return `https://wa.me/${encodeURIComponent(e164.replace(/^\+/, ""))}?text=${encodeURIComponent(text)}`;
  }

  if (recipients.length === 0) return null;

  if (recipients.length === 1) {
    const link = whatsappLink(recipients[0].phone);
    return (
      <a
        href={link ?? fallbackHref ?? url}
        target="_blank"
        rel="noopener"
        className={buttonClassName}
      >
        {label ?? t("invman.sendInvitation")}
      </a>
    );
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setPicking((v) => !v)}
        aria-expanded={picking}
        className={`${buttonClassName} w-full cursor-pointer`}
      >
        {t("invman.sendInvitation")} ▾
      </button>
      {picking && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
          <p className="px-1 pb-1 text-xs font-medium text-slate-500">
            {t("invman.chooseRecipient")}
          </p>
          <ul className="divide-y divide-slate-100">
            {recipients.map((r) => {
              const link = whatsappLink(r.phone);
              return (
                <li key={r.guestId}>
                  <a
                    href={link ?? url ?? fallbackHref ?? "#"}
                    target="_blank"
                    rel="noopener"
                    onClick={() => setPicking(false)}
                    className="flex items-center justify-between gap-2 rounded-md px-2 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <span className="min-w-0 truncate font-medium">{r.name}</span>
                    <span className="shrink-0 text-xs text-slate-400">{r.phone}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
