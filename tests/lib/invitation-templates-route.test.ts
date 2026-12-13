import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  findMany,
  findFirst,
  create,
  updateMany,
  deleteTemplate,
  weddingUpdate,
  transaction,
} = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  updateMany: vi.fn(),
  deleteTemplate: vi.fn(),
  weddingUpdate: vi.fn(),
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
    invitationTemplate: {
      findMany,
      findFirst,
      create,
      delete: deleteTemplate,
    },
    invitation: { updateMany },
    wedding: { update: weddingUpdate },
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

import { POST, DELETE } from "../../src/app/api/invitation-templates/route";

function req(body?: unknown, url = "http://localhost/api/invitation-templates") {
  return new Request(url, {
    method: body === undefined ? "DELETE" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn({
      invitation: { updateMany },
      invitationTemplate: { delete: deleteTemplate },
    })
  );
});

describe("POST /api/invitation-templates", () => {
  it("rejects a duplicate name with 409", async () => {
    findFirst.mockResolvedValue({ id: "t1", name: "Elegante" });
    const res = await POST(req({ name: "Elegante" }));
    expect(res.status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });

  it("creates a template seeded from DEFAULT_TEMPLATE", async () => {
    findFirst.mockResolvedValue(null);
    create.mockResolvedValue({ id: "t2", name: "Rústica", version: 1 });

    const res = await POST(req({ name: "Rústica" }));
    expect(res.status).toBe(201);
    expect(create.mock.calls[0][0].data.name).toBe("Rústica");
    expect(create.mock.calls[0][0].data.content).toBeTruthy();
  });
});

describe("DELETE /api/invitation-templates", () => {
  it("refuses to delete the last template", async () => {
    findFirst.mockResolvedValue({ id: "t1" });
    findMany.mockResolvedValue([]);

    const res = await DELETE(
      req(undefined, "http://localhost/api/invitation-templates?id=t1")
    );
    expect(res.status).toBe(409);
    expect(deleteTemplate).not.toHaveBeenCalled();
  });

  it("moves the template's invitations to the first remaining one", async () => {
    findFirst.mockResolvedValue({ id: "t1" });
    findMany.mockResolvedValue([{ id: "t2" }]);

    const res = await DELETE(
      req(undefined, "http://localhost/api/invitation-templates?id=t1")
    );
    expect(res.status).toBe(200);
    expect(updateMany).toHaveBeenCalledWith({
      where: { weddingId: "w1", templateId: "t1" },
      data: { templateId: "t2" },
    });
    expect(deleteTemplate).toHaveBeenCalledWith({ where: { id: "t1" } });
  });
});
