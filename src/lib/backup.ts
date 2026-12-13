/**
 * Backup file format for the panel's "export / restore" section (Perfil).
 *
 * The file is plain, readable JSON — one object with every row that belongs to
 * the wedding — so a couple can keep it offline and restore without the
 * server-side pipeline (deploy/backup: pg_dump → age → R2). It is therefore a
 * *user-facing* contract: bump `BACKUP_VERSION` and keep `backupSchema` able to
 * read the previous version when anything here changes.
 *
 * Deliberately NOT included:
 *   - `User` rows (password hashes / emails of other accounts) — restore runs
 *     from an authenticated session, so the account already exists.
 *   - photo binaries (only their metadata), because a gallery would turn a few
 *     KB of JSON into hundreds of MB.
 *   - OTP codes / auth email tokens: short-lived secrets, never worth keeping.
 */
import { z } from "zod";

export const BACKUP_KIND = "bodapp-backup";
export const BACKUP_VERSION = 1;

/** Hard cap for an uploaded file, enforced by the route before parsing. */
export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;

const isoDate = z.string().min(4);
const nullableIso = z.string().nullable().optional();

const weddingSchema = z.object({
  slug: z.string().min(1),
  coupleNameA: z.string(),
  coupleNameB: z.string(),
  bankAccount: z.string().nullable().optional().default(null),
  email: z.string().nullable().optional().default(null),
  venue: z.string().nullable().optional().default(null),
  date: nullableIso.default(null),
  locale: z.string().optional().default("es"),
});

const guestSchema = z.object({
  id: z.string().min(1),
  fullName: z.string().min(1),
  alias: z.string().nullable().optional().default(null),
  relationshipContext: z.string().nullable().optional().default(null),
  phone: z.string().nullable().optional().default(null),
  allergies: z.array(z.string()).optional().default([]),
  musicPrefs: z.array(z.string()).optional().default([]),
  favoriteSong: z.string().nullable().optional().default(null),
  paperInvitation: z.boolean().optional().default(false),
  plusOneAllowed: z.boolean().optional().default(false),
  plusOneName: z.string().nullable().optional().default(null),
  isChild: z.boolean().optional().default(false),
  needsAccommodation: z.boolean().nullable().optional().default(null),
  rsvpStatus: z.enum(["pending", "confirmed", "declined"]).optional().default("pending"),
  tableId: z.string().nullable().optional().default(null),
  seatNumber: z.number().int().nullable().optional().default(null),
  photoUrl: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
  invitationToken: z.string().min(1),
  invitationId: z.string().nullable().optional().default(null),
  createdAt: isoDate.optional(),
  updatedAt: isoDate.optional(),
});

const guestRelationSchema = z.object({
  id: z.string().min(1),
  guestAId: z.string().min(1),
  guestBId: z.string().min(1),
  relationType: z.string().min(1),
});

const invitationSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  acceptedPhones: z.array(z.string()).optional().default([]),
  content: z.unknown().nullable().optional().default(null),
  sent: z.boolean().optional().default(false),
  templateId: z.string().nullable().optional().default(null),
  createdAt: isoDate.optional(),
});

const templateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.number().int().optional().default(1),
  content: z.unknown(),
  publishedAt: nullableIso.default(null),
  createdAt: isoDate.optional(),
  updatedAt: isoDate.optional(),
});

const tableSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  shape: z.string().optional().default("round"),
  capacity: z.number().int().optional().default(8),
  positionX: z.number().optional().default(0),
  positionY: z.number().optional().default(0),
});

const decorationSchema = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  label: z.string().nullable().optional().default(null),
  positionX: z.number().optional().default(0),
  positionY: z.number().optional().default(0),
  tableId: z.string().nullable().optional().default(null),
});

const taskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().nullable().optional().default(null),
  category: z.enum(["legal", "vendors", "timing", "gifts"]),
  priority: z.enum(["low", "medium", "high"]).optional().default("medium"),
  status: z.enum(["todo", "in_progress", "done", "blocked"]).optional().default("todo"),
  dueDate: nullableIso.default(null),
  assigneeId: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
  createdAt: isoDate.optional(),
});

const photoSchema = z.object({
  id: z.string().min(1),
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  size: z.number().int().optional().default(0),
  purpose: z.string().optional().default("gallery"),
  createdAt: isoDate.optional(),
});

export const backupSchema = z.object({
  kind: z.literal(BACKUP_KIND),
  version: z.number().int().min(1).max(BACKUP_VERSION),
  exportedAt: isoDate,
  wedding: weddingSchema,
  guests: z.array(guestSchema).optional().default([]),
  guestRelations: z.array(guestRelationSchema).optional().default([]),
  tables: z.array(tableSchema).optional().default([]),
  decorations: z.array(decorationSchema).optional().default([]),
  tasks: z.array(taskSchema).optional().default([]),
  invitations: z.array(invitationSchema).optional().default([]),
  invitationTemplates: z.array(templateSchema).optional().default([]),
  photos: z.array(photoSchema).optional().default([]),
});

export type Backup = z.infer<typeof backupSchema>;
export type BackupWedding = Backup["wedding"];

/** Counts shown before/after a restore, in the order the panel lists them. */
export interface BackupSummary {
  guests: number;
  tables: number;
  tasks: number;
  invitations: number;
  templates: number;
  decorations: number;
  photos: number;
}

export function summarizeBackup(backup: Backup): BackupSummary {
  return {
    guests: backup.guests.length,
    tables: backup.tables.length,
    tasks: backup.tasks.length,
    invitations: backup.invitations.length,
    templates: backup.invitationTemplates.length,
    decorations: backup.decorations.length,
    photos: backup.photos.length,
  };
}

/**
 * Cross-check every foreign key that lives inside the file. Restore inserts
 * rows with their original ids, so an id pointing outside the file would either
 * fail mid-transaction or — worse — attach data to another wedding's rows.
 * Returns human-readable problems; empty array = the file is self-consistent.
 */
export function findBrokenReferences(backup: Backup): string[] {
  const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
  const guests = ids(backup.guests);
  const tables = ids(backup.tables);
  const templates = ids(backup.invitationTemplates);
  const invitations = ids(backup.invitations);

  const problems: string[] = [];

  for (const g of backup.guests) {
    if (g.tableId && !tables.has(g.tableId)) {
      problems.push(`guest ${g.id} references table ${g.tableId}`);
    }
    if (g.invitationId && !invitations.has(g.invitationId)) {
      problems.push(`guest ${g.id} references invitation ${g.invitationId}`);
    }
  }
  for (const i of backup.invitations) {
    if (i.templateId && !templates.has(i.templateId)) {
      problems.push(`invitation ${i.id} references template ${i.templateId}`);
    }
  }
  for (const r of backup.guestRelations) {
    if (!guests.has(r.guestAId) || !guests.has(r.guestBId)) {
      problems.push(`relation ${r.id} references a guest outside the file`);
    }
  }
  for (const d of backup.decorations) {
    if (d.tableId && !tables.has(d.tableId)) {
      problems.push(`decoration ${d.id} references table ${d.tableId}`);
    }
  }

  return problems;
}

/**
 * `bodapp-<slug>-2026-12-13.json`. ASCII-only: the value goes into a
 * Content-Disposition header, so accents from the slug must not reach it.
 */
export function backupFilename(slug: string, now: Date): string {
  const safe = slug
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  const day = now.toISOString().slice(0, 10);
  return `bodapp-${safe || "boda"}-${day}.json`;
}

/**
 * Order matters on restore: parents before children. Kept here (not in the
 * route) so a test can assert the whole dependency chain in one place.
 */
export const RESTORE_ORDER = [
  "invitationTemplates",
  "tables",
  "invitations",
  "guests",
  "guestRelations",
  "decorations",
  "tasks",
  "photos",
] as const;

/** Reverse of RESTORE_ORDER, plus the rows that hang off invitations. */
export const CLEAR_ORDER = [
  "otpCodes",
  "photos",
  "tasks",
  "decorations",
  "guestRelations",
  "guests",
  "invitations",
  "tables",
  "invitationTemplates",
] as const;
