import { z } from "zod";
import { normalizeTemplateContent } from "./invitation";

/** Per-invitation text/image overrides; venue comes from the Wedding row (Profile). */
export interface InvitationContent {
  imageUrl: string | null;
  titleA: string;
  titleB: string;
  message: string;
  date: string;
  time: string;
  dressCode: string;
  schedule: string;
  directions: string;
  accommodation: string;
  /** Line under the bank account; blank = the template's text (or the
   *  localized default when the template's is also blank). */
  bankHelp: string;
}

export function normalizeInvitationContent(raw: unknown): InvitationContent {
  const r = (raw ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof r[key] === "string" ? String(r[key]) : "");
  return {
    imageUrl: typeof r.imageUrl === "string" && r.imageUrl.trim() ? r.imageUrl.trim() : null,
    titleA: text("titleA"), titleB: text("titleB"), message: text("message"),
    date: text("date"), time: text("time"),
    dressCode: text("dressCode"), schedule: text("schedule"),
    directions: text("directions"), accommodation: text("accommodation"),
    bankHelp: text("bankHelp"),
  };
}

/** Text keys the per-invitation editor fills from the linked template. */
const TEMPLATE_FILL_KEYS = [
  "message",
  "date",
  "time",
  "dressCode",
  "schedule",
  "directions",
  "accommodation",
  "bankHelp",
] as const;

/**
 * Effective per-invitation content for the editor: the invitation's own
 * overrides, with any blank text field filled from the SELECTED TEMPLATE's
 * text. Names and image are NOT filled — the real invitation takes names
 * from the Wedding/inline titleA-titleB (template titles never render
 * publicly) and the image is per-invitation. Pure.
 */
export function fillInvitationContentFromTemplate(
  invitationRaw: unknown,
  templateRaw: unknown
): InvitationContent {
  const inv = normalizeInvitationContent(invitationRaw);
  const tpl = normalizeTemplateContent(templateRaw);
  for (const key of TEMPLATE_FILL_KEYS) {
    if (!inv[key].trim()) inv[key] = tpl[key];
  }
  return inv;
}

export const invitationContentSchema = z.object({
  imageUrl: z.string().max(500).nullable().optional(),
  titleA: z.string().max(200).optional(), titleB: z.string().max(200).optional(),
  message: z.string().max(2000).optional(), date: z.string().max(100).optional(),
  time: z.string().max(100).optional(),
  dressCode: z.string().max(200).optional(), schedule: z.string().max(3000).optional(),
  directions: z.string().max(2000).optional(), accommodation: z.string().max(2000).optional(),
  bankHelp: z.string().max(500).optional(),
});