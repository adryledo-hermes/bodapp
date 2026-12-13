import { beforeEach, describe, expect, it, vi } from "vitest";

/** Every Prisma model the backup route touches, with just the methods it uses. */
const models = vi.hoisted(() => {
  const mk = () => ({
    findMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    createMany: vi.fn(),
    deleteMany: vi.fn(),
    update: vi.fn(),
  });
  return {
    wedding: mk(),
    guest: mk(),
    guestRelation: mk(),
    table: mk(),
    decoration: mk(),
    task: mk(),
    invitation: mk(),
    invitationTemplate: mk(),
    photo: mk(),
    otpCode: mk(),
  };
});

const transaction = vi.hoisted(() => vi.fn());

vi.mock("next/server", () => {
  class MockNextResponse extends Response {
    static json(body: unknown, init?: ResponseInit) {
      return new Response(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: { "Content-Type": "application/json" },
      });
    }
  }
  return { NextResponse: MockNextResponse };
});

vi.mock("@/lib/db", () => ({
  prisma: { ...models, $transaction: transaction },
}));

vi.mock("@/lib/auth-guard", () => ({
  requireSession: async () => ({ session: { weddingId: "w1", userId: "u1" }, error: null }),
}));

import { GET, POST } from "../../src/app/api/backup/route";

const weddingRow = {
  slug: "ana-y-luis",
  coupleNameA: "Ana",
  coupleNameB: "Luis",
  bankAccount: "ES00",
  email: "ana@example.com",
  venue: "Finca",
  date: new Date("2027-06-12T00:00:00.000Z"),
  locale: "es",
};

const file = {
  kind: "bodapp-backup",
  version: 1,
  exportedAt: "2026-12-13T20:00:00.000Z",
  wedding: { slug: "ana-y-luis", coupleNameA: "Ana", coupleNameB: "Luis" },
  guests: [
    { id: "g1", fullName: "María", invitationToken: "tok-1", tableId: "t1" },
  ],
  tables: [{ id: "t1", name: "Mesa 1" }],
  invitationTemplates: [{ id: "tp1", name: "Principal", content: {} }],
  invitations: [{ id: "i1", title: "Familia", templateId: "tp1" }],
  decorations: [{ id: "d1", kind: "centerpiece", tableId: "t1" }],
  tasks: [{ id: "k1", title: "Juzgado", category: "legal" }],
  photos: [{ id: "p1", filename: "a.jpg", mimeType: "image/jpeg", size: 10 }],
};

function post(body: unknown) {
  return new Request("http://localhost/api/backup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // GET passes an array of promises; POST passes a callback with the tx client.
  transaction.mockImplementation(async (arg: unknown) =>
    Array.isArray(arg) ? Promise.all(arg) : (arg as (tx: unknown) => unknown)(models)
  );
  for (const model of Object.values(models)) {
    model.findMany.mockResolvedValue([]);
  }
});

describe("GET /api/backup", () => {
  it("returns an attachable JSON file with the wedding's data", async () => {
    models.wedding.findUniqueOrThrow.mockResolvedValue(weddingRow);
    models.guest.findMany.mockResolvedValue([
      { id: "g1", fullName: "María", invitationToken: "t", createdAt: new Date("2026-01-01") },
    ]);

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toContain('filename="bodapp-ana-y-luis-');
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    const body = await res.json();
    expect(body.kind).toBe("bodapp-backup");
    expect(body.version).toBe(1);
    expect(body.wedding.slug).toBe("ana-y-luis");
    expect(body.guests).toHaveLength(1);
    // Dates travel as ISO strings, never as Date objects.
    expect(typeof body.wedding.date).toBe("string");
    expect(body.wedding.date).toBe("2027-06-12T00:00:00.000Z");
  });

  it("scopes every query to the session's wedding", async () => {
    models.wedding.findUniqueOrThrow.mockResolvedValue(weddingRow);
    await GET();

    expect(models.wedding.findUniqueOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "w1" } })
    );
    for (const model of Object.values(models)) {
      for (const call of model.findMany.mock.calls) {
        expect(call[0]).toMatchObject({ where: { weddingId: "w1" } });
      }
    }
  });

  it("fails loudly instead of shipping a file it cannot read back", async () => {
    // A wedding row missing a required field is exactly what a half-migrated DB
    // would produce; the route must refuse rather than hand out a broken file.
    models.wedding.findUniqueOrThrow.mockResolvedValue({ ...weddingRow, coupleNameB: undefined });

    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "export_failed" });
  });
});

describe("POST /api/backup", () => {
  it("requires the explicit confirmation word", async () => {
    const res = await POST(post({ backup: file }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "confirmation_required" });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("rejects a file that is not a Bodapp backup", async () => {
    const res = await POST(post({ confirm: "REPLACE", backup: { ...file, kind: "x" } }));
    expect(res.status).toBe(400);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("rejects a file whose ids point at rows outside the file", async () => {
    const evil = {
      ...file,
      guests: [{ id: "g1", fullName: "María", invitationToken: "t", tableId: "OTHER-TENANT" }],
    };
    const res = await POST(post({ confirm: "REPLACE", backup: evil }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid references");
    expect(transaction).not.toHaveBeenCalled();
  });

  it("replaces the wedding's rows inside one transaction", async () => {
    models.wedding.update.mockResolvedValue(weddingRow);

    const res = await POST(post({ confirm: "REPLACE", backup: file }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      restored: { guests: 1, tables: 1, tasks: 1, invitations: 1, templates: 1, decorations: 1, photos: 1 },
    });

    // Everything cleared is scoped to this wedding; OTP codes go first and are
    // reached through their invitation (they have no weddingId of their own).
    expect(models.otpCode.deleteMany).toHaveBeenCalledWith({
      where: { invitation: { weddingId: "w1" } },
    });
    for (const name of [
      "photo",
      "task",
      "decoration",
      "guestRelation",
      "guest",
      "invitation",
      "table",
      "invitationTemplate",
    ] as const) {
      expect(models[name].deleteMany).toHaveBeenCalledWith({ where: { weddingId: "w1" } });
    }

    // Parents before children: the guest must land after its table.
    const guesses = models.guest.createMany.mock.calls[0][0].data[0];
    expect(guesses.weddingId).toBe("w1");
    expect(guesses.tableId).toBe("t1");
    expect(models.guest.createMany.mock.invocationCallOrder[0]).toBeGreaterThan(
      models.table.createMany.mock.invocationCallOrder[0]
    );
    expect(models.table.createMany.mock.invocationCallOrder[0]).toBeGreaterThan(
      models.invitationTemplate.createMany.mock.invocationCallOrder[0]
    );
  });

  it("never rewrites the slug (sent invitation links depend on it)", async () => {
    models.wedding.update.mockResolvedValue(weddingRow);
    await POST(
      post({ confirm: "REPLACE", backup: { ...file, wedding: { ...file.wedding, slug: "otra" } } })
    );
    const data = models.wedding.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("slug");
    expect(data.coupleNameA).toBe("Ana");
  });

  it("reports a failed transaction as 500 rather than pretending it worked", async () => {
    models.guest.createMany.mockRejectedValue(new Error("unique violation"));
    const res = await POST(post({ confirm: "REPLACE", backup: file }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "restore_failed" });
  });
});
