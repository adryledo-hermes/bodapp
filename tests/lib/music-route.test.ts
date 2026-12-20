import { describe, expect, it, vi, beforeEach } from "vitest";

const { weddingFindUnique, weddingUpdate, guestFindMany, guestUpdate, transaction } =
  vi.hoisted(() => ({
    weddingFindUnique: vi.fn(),
    weddingUpdate: vi.fn(),
    guestFindMany: vi.fn(),
    guestUpdate: vi.fn(),
    transaction: vi.fn(),
  }));

vi.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) =>
      new Response(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: { "Content-Type": "application/json" },
      }),
  },
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    wedding: { findUnique: weddingFindUnique, update: weddingUpdate },
    guest: { findMany: guestFindMany, update: guestUpdate },
    $transaction: transaction,
  },
}));

vi.mock("@/lib/auth-guard", () => ({
  requireSession: async () => ({ session: { weddingId: "w1" } }),
  tenantWhere: (session: { weddingId: string }, extra = {}) => ({
    ...extra,
    weddingId: session.weddingId,
  }),
}));

import { GET, PATCH } from "../../src/app/api/wedding/music/route";

function patchReq(body: unknown) {
  return new Request("http://localhost/api/wedding/music", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  transaction.mockImplementation(
    async (fn: (tx: unknown) => unknown) =>
      fn({
        wedding: { update: weddingUpdate },
        guest: { findMany: guestFindMany, update: guestUpdate },
      })
  );
});

describe("GET /api/wedding/music", () => {
  it("reports how many guests picked each genre", async () => {
    weddingFindUnique.mockResolvedValue({ musicGenres: ["Pop", "Rock"] });
    guestFindMany.mockResolvedValue([
      { musicPrefs: ["pop", "Pop"] },
      { musicPrefs: ["Rock"] },
      { musicPrefs: [] },
    ]);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.usage).toEqual({ Pop: 1, Rock: 1 });
  });
});

describe("PATCH /api/wedding/music", () => {
  it("prunes a removed genre from every guest's picks", async () => {
    weddingFindUnique.mockResolvedValue({ musicGenres: ["Pop", "Rock"] });
    weddingUpdate.mockResolvedValue({ musicGenres: ["Rock"] });
    guestFindMany.mockResolvedValue([
      { id: "g1", musicPrefs: ["Pop", "Rock", "Mi otra cosa"] },
      { id: "g2", musicPrefs: ["Rock"] },
    ]);
    guestUpdate.mockResolvedValue({});

    const res = await PATCH(patchReq({ musicGenres: ["Rock"] }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.musicGenres).toEqual(["Rock"]);
    expect(body.usage).toEqual({ Rock: 2 });
    // Only the guest who picked Pop is rewritten; free text survives.
    expect(guestUpdate).toHaveBeenCalledTimes(1);
    expect(guestUpdate.mock.calls[0][0]).toEqual({
      where: { id: "g1" },
      data: { musicPrefs: ["Rock", "Mi otra cosa"] },
    });
  });

  it("leaves picks alone when nothing was removed", async () => {
    weddingFindUnique.mockResolvedValue({ musicGenres: ["Pop"] });
    weddingUpdate.mockResolvedValue({ musicGenres: ["Pop", "Rock"] });

    const res = await PATCH(patchReq({ musicGenres: ["Pop", "Rock"] }));

    expect(res.status).toBe(200);
    expect(guestFindMany).not.toHaveBeenCalled();
    expect(guestUpdate).not.toHaveBeenCalled();
  });
});
