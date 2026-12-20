import { beforeEach, describe, expect, it, vi } from "vitest";

const { findFirst, update, create, weddingUpdate, transaction } = vi.hoisted(
  () => ({
    findFirst: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
    weddingUpdate: vi.fn(),
    transaction: vi.fn(),
  })
);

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

import { POST } from "../../src/app/api/invitation-template/route";

function req(body: unknown) {
  return new Request("http://localhost/api/invitation-template", {
    method: "POST",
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
        invitationTemplate: { findFirst, update, create },
      })
  );
  weddingUpdate.mockResolvedValue({});
});

describe("POST /api/invitation-template", () => {
  it("renames the template and persists the editable bank-help text", async () => {
    findFirst.mockResolvedValue({ id: "t1", name: "Vieja", version: 2 });
    update.mockResolvedValue({
      id: "t1",
      name: "Elegante",
      version: 3,
      publishedAt: new Date(),
      content: { bankHelp: "Aporta lo que puedas" },
    });

    const res = await POST(
      req({
        templateId: "11111111-1111-4111-8111-111111111111",
        name: "Elegante",
        content: { bankHelp: "Aporta lo que puedas" },
      })
    );

    expect(res.status).toBe(200);
    const data = update.mock.calls[0][0].data;
    expect(data.name).toBe("Elegante");
    expect(data.content.bankHelp).toBe("Aporta lo que puedas");
    expect(data.version).toBe(3);
  });

  it("answers 409 template name taken when the rename collides", async () => {
    findFirst.mockResolvedValue({ id: "t1", name: "Vieja", version: 2 });
    const clash = new Error("unique") as Error & { code?: string };
    clash.code = "P2002";
    update.mockRejectedValue(clash);

    const res = await POST(req({ templateId: "11111111-1111-4111-8111-111111111111", name: "Elegante" }));

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("template name taken");
  });
});
