/**
 * Text keys an invitation may override. Any of them present in
 * `Invitation.content` means the couple edited that invitation by hand; the
 * override always wins over the template, and publishing the template never
 * touches it. Personal fields (imageUrl, titleA, titleB) are not text overrides.
 */
export const INVITATION_TEXT_KEYS = [
  "message",
  "date",
  "time",
  "dressCode",
  "schedule",
  "directions",
  "accommodation",
  "bankHelp",
] as const;

/** Copy of `raw` without the text override keys. Non-objects become {}. */
export function stripInvitationText(raw: unknown): Record<string, unknown> {
  const source =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const next: Record<string, unknown> = { ...source };
  for (const key of INVITATION_TEXT_KEYS) delete next[key];
  return next;
}

/** True when the invitation carries any text override (i.e. was customised). */
export function hasInvitationText(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const source = raw as Record<string, unknown>;
  return INVITATION_TEXT_KEYS.some((key) => key in source);
}

/**
 * True when the invitation's custom text no longer matches the template it is
 * linked to — the case where the panel must ask
 * "The text in this invitation is different from the template. Do you want to
 * use the text from the template?".
 * An invitation without overrides never differs (it renders the template live).
 */
export function invitationTextDiffers(
  invitationContent: unknown,
  templateContent: unknown
): boolean {
  if (!hasInvitationText(invitationContent)) return false;
  const inv = invitationContent as Record<string, unknown>;
  const tpl = (templateContent && typeof templateContent === "object"
    ? templateContent
    : {}) as Record<string, unknown>;
  return INVITATION_TEXT_KEYS.some((key) => {
    if (!(key in inv)) return false;
    const a = typeof inv[key] === "string" ? (inv[key] as string).trim() : "";
    const b = typeof tpl[key] === "string" ? (tpl[key] as string).trim() : "";
    return a !== b;
  });
}
