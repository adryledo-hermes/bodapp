import { describe, expect, it, vi, beforeEach } from "vitest";

const {
  findFirst,
  update,
  templateFindFirst,
} = vi.hoisted(() => ({
  findFirst: vi.fn(),
  update: vi.fn(),
  templateFindFirst: vi.fn(),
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
    invitation: { findFirst, update },
    invitationTemplate: { findFirst: templateFindFirst },
  },
}));

vi.mock("@/lib/auth-guard", () => ({
  requireSession: async () => ({ session: { weddingId: "w1" } }),
  tenantWhere: (session: { weddingId: string }, extra = {}) => ({
    ...extra,
    weddingId: session.weddingId,
  }),
}));

import { PATCH } from "../../src/app/api/invitations/[id]/route";

const ctx = { params: Promise.resolve({ id: "inv-1" }) };

function req(body: unknown) {
  return new Request("http://localhost/api/invitations/inv-1", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const OWNED = {
  id: "inv-1",
  weddingId: "w1",
  content: {
    message: "custom text",
    dressCode: "Formal",
    bankHelp: "Texto propio bajo la cuenta",
    imageUrl: "/api/photos/1/file",
    titleA: "Ana",
  },
};

/** Raw DB row as the route's guest select returns it: fullName is the
 *  couple-only nickname, alias is the name shown on the invitation. */
const RAW_GUEST = {
  id: "g1",
  fullName: "ApodoSecreto",
  alias: "Nombre En Invitación",
  phone: "+34600000000",
  isChild: false,
  allergies: ["Nueces"],
  musicPrefs: [],
  favoriteSong: null,
  plusOneAllowed: false,
  plusOneName: null,
  rsvpStatus: "pending",
  needsAccommodation: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  findFirst.mockResolvedValue(OWNED);
  update.mockImplementation(async ({ data }: { data: unknown }) => ({
    ...OWNED,
    ...(data as object),
    guests: [RAW_GUEST],
  }));
});

describe("PATCH /api/invitations/[id]", () => {
  it("changes the template without touching the custom text", async () => {
    templateFindFirst.mockResolvedValue({ id: "tpl-2" });

    const res = await PATCH(req({ templateId: "tpl-2" }), ctx);
    expect(res.status).toBe(200);

    const data = update.mock.calls[0][0].data;
    expect(data.templateId).toBe("tpl-2");
    expect(data.content).toBeUndefined();
  });

  it("useTemplateText clears only the text overrides", async () => {
    const res = await PATCH(req({ useTemplateText: true }), ctx);
    expect(res.status).toBe(200);

    const data = update.mock.calls[0][0].data;
    expect(data.content).toEqual({
      imageUrl: "/api/photos/1/file",
      titleA: "Ana",
    });
  });

  it("returns plated guests: the preview name is the name in invitation, not the nickname", async () => {
    const res = await PATCH(req({ sent: false }), ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.invitation.guests).toHaveLength(1);
    expect(body.invitation.guests[0].fullName).toBe("Nombre En Invitación");
    expect(body.invitation.guests[0].phone).toBe("+34600000000");
  });

  it("rejects a template from another wedding", async () => {
    templateFindFirst.mockResolvedValue(null);

    const res = await PATCH(req({ templateId: "other-tenant" }), ctx);
    expect(res.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});
