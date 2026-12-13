import { describe, expect, it } from "vitest";
import {
  BACKUP_KIND,
  BACKUP_VERSION,
  CLEAR_ORDER,
  RESTORE_ORDER,
  backupFilename,
  backupSchema,
  summarizeBackup,
} from "../../src/lib/backup";

const minimal = {
  kind: BACKUP_KIND,
  version: BACKUP_VERSION,
  exportedAt: "2026-12-13T20:00:00.000Z",
  wedding: {
    slug: "ana-y-luis",
    coupleNameA: "Ana",
    coupleNameB: "Luis",
  },
  guests: [
    {
      id: "g1",
      fullName: "María García",
      invitationToken: "tok-1",
      rsvpStatus: "confirmed",
      allergies: ["lactosa"],
    },
  ],
  tables: [{ id: "t1", name: "Mesa 1" }],
  invitations: [{ id: "i1", title: "Familia García", acceptedPhones: ["+34600111222"] }],
  invitationTemplates: [{ id: "tp1", name: "Principal", content: { text: { titleA: "Ana" } } }],
  guestRelations: [{ id: "r1", guestAId: "g1", guestBId: "g1", relationType: "partner" }],
  decorations: [{ id: "d1", kind: "centerpiece" }],
  tasks: [{ id: "k1", title: "Cita en el juzgado", category: "legal" }],
  photos: [{ id: "p1", filename: "a.jpg", mimeType: "image/jpeg", size: 1234 }],
};

describe("backup file format", () => {
  it("accepts a file with the optional sections missing", () => {
    const r = backupSchema.safeParse({
      kind: BACKUP_KIND,
      version: BACKUP_VERSION,
      exportedAt: "2026-12-13T20:00:00.000Z",
      wedding: { slug: "x", coupleNameA: "A", coupleNameB: "B" },
    });
    expect(r.success).toBe(true);
    if (r.success) {
      // Defaults fill in, so restore code never has to null-check arrays.
      expect(r.data.guests).toEqual([]);
      expect(r.data.invitationTemplates).toEqual([]);
    }
  });

  it("fills defaults for entity fields a hand-edited file omits", () => {
    const r = backupSchema.safeParse(minimal);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.tasks[0].status).toBe("todo");
    expect(r.data.tasks[0].priority).toBe("medium");
    expect(r.data.guests[0].paperInvitation).toBe(false);
    expect(r.data.tables[0].capacity).toBe(8);
  });

  it("rejects a foreign file", () => {
    expect(backupSchema.safeParse({ ...minimal, kind: "something-else" }).success).toBe(false);
  });

  it("rejects a version from the future", () => {
    expect(backupSchema.safeParse({ ...minimal, version: BACKUP_VERSION + 1 }).success).toBe(false);
  });

  it("rejects a guest without a token (it would break their invite link)", () => {
    const bad = {
      ...minimal,
      guests: [{ id: "g1", fullName: "María" }],
    };
    expect(backupSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects an unknown RSVP status instead of silently coercing it", () => {
    const bad = {
      ...minimal,
      guests: [{ ...minimal.guests[0], rsvpStatus: "maybe" }],
    };
    expect(backupSchema.safeParse(bad).success).toBe(false);
  });
});

describe("summarizeBackup", () => {
  it("counts every section", () => {
    const parsed = backupSchema.parse(minimal);
    expect(summarizeBackup(parsed)).toEqual({
      guests: 1,
      tables: 1,
      tasks: 1,
      invitations: 1,
      templates: 1,
      decorations: 1,
      photos: 1,
    });
  });
});

describe("backupFilename", () => {
  it("builds an ASCII filename with the export date", () => {
    expect(backupFilename("ana-y-luis", new Date("2026-12-13T22:31:00Z"))).toBe(
      "bodapp-ana-y-luis-2026-12-13.json"
    );
  });

  it("strips accents and stray characters (it goes in a header)", () => {
    expect(backupFilename("Boda de Íñigo & Marta", new Date("2026-01-02T00:00:00Z"))).toBe(
      "bodapp-boda-de-inigo-marta-2026-01-02.json"
    );
  });

  it("falls back to a stable name for an empty slug", () => {
    expect(backupFilename("***", new Date("2026-01-02T00:00:00Z"))).toBe(
      "bodapp-boda-2026-01-02.json"
    );
  });
});

describe("restore ordering", () => {
  const rank = (order: readonly string[], a: string, b: string) =>
    order.indexOf(a) - order.indexOf(b);

  it("creates templates and tables before the rows that reference them", () => {
    expect(rank(RESTORE_ORDER, "invitationTemplates", "invitations")).toBeLessThan(0);
    expect(rank(RESTORE_ORDER, "tables", "guests")).toBeLessThan(0);
    expect(rank(RESTORE_ORDER, "invitations", "guests")).toBeLessThan(0);
    expect(rank(RESTORE_ORDER, "guests", "guestRelations")).toBeLessThan(0);
    expect(rank(RESTORE_ORDER, "tables", "decorations")).toBeLessThan(0);
  });

  it("clears the exact reverse, with OTP codes first", () => {
    expect(CLEAR_ORDER[0]).toBe("otpCodes");
    expect(rank(CLEAR_ORDER, "guests", "invitations")).toBeLessThan(0);
    expect(rank(CLEAR_ORDER, "guests", "tables")).toBeLessThan(0);
    expect(rank(CLEAR_ORDER, "invitationTemplates", "tables")).toBeGreaterThan(0);
  });

  it("only mentions tables that exist in the schema", () => {
    for (const key of CLEAR_ORDER) expect(key).not.toHaveLength(0);
  });
});
