import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireSession, tenantWhere } from "@/lib/auth-guard";
import { z } from "zod";
import { buildAcceptedPhones, INVITATION_GUEST_ORDER } from "@/lib/invitations";
import { pickTemplate } from "@/lib/invitation-template-pick";
import { publicPlateOf, type InviteeGuest } from "@/lib/invitation-public";

/** Guest fields the panel preview needs, plated exactly like the invitaciones
 *  page (`publicPlateOf` + phone): `fullName` on the plate IS the name shown
 *  on the invitation (alias when filled, else nickname) — raw rows would put
 *  the nickname back in the preview. */
const GUEST_PLATE_SELECT = {
  id: true,
  fullName: true,
  alias: true,
  phone: true,
  isChild: true,
  allergies: true,
  musicPrefs: true,
  favoriteSong: true,
  plusOneAllowed: true,
  plusOneName: true,
  rsvpStatus: true,
  needsAccommodation: true,
} as const;

function plateGuests<T extends { phone: string | null }>(guests: T[]) {
  // Duck-typed select: fields `publicPlateOf` never reads (paperInvitation,
  // tableId, notes) are not selected — same as the invitaciones page.
  return guests.map((g) => ({
    ...publicPlateOf(g as unknown as InviteeGuest),
    phone: g.phone,
  }));
}

const createSchema = z.object({
  title: z.string().min(1, "Título requerido").max(120),
  guestIds: z.array(z.string().min(1)).min(1, "Elige al menos un invitado"),
  /** Template the new invitation renders. Falls back to the wedding's first. */
  templateId: z.string().uuid().optional(),
});

/**
 * Invitation CRUD (couple panel).
 *
 *   GET    /api/invitations            → list invitations (with guests)
 *   POST   /api/invitations            → create a personalised invitation from
 *                                        a manual group of guests
 *   DELETE /api/invitations/[id]       → remove it (kept in [id]/route.ts)
 *
 * Creating an invitation links each chosen guest to it (guest.invitationId) and
 * derives acceptedPhones from their phone numbers — that is what the public
 * OTP portal validates against.
 */
export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const invitations = await prisma.invitation.findMany({
    where: tenantWhere(auth.session),
    include: {
      guests: { select: GUEST_PLATE_SELECT, orderBy: INVITATION_GUEST_ORDER },
      _count: { select: { otpCodes: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({
    invitations: invitations.map((inv) => ({
      ...inv,
      guests: plateGuests(inv.guests),
    })),
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  // All chosen guests must belong to this wedding (tenant boundary).
  const guests = await prisma.guest.findMany({
    where: {
      id: { in: parsed.data.guestIds },
      weddingId: auth.session.weddingId,
    },
  });
  if (guests.length !== new Set(parsed.data.guestIds).size) {
    return NextResponse.json({ error: "guest not found" }, { status: 404 });
  }

  // A guest that already has an invitation can't be invited again — the UI
  // disables them, and the server enforces it (defense in depth).
  const alreadyInvited = guests.find((g) => g.invitationId !== null);
  if (alreadyInvited) {
    return NextResponse.json(
      { error: "already invited", guestId: alreadyInvited.id },
      { status: 409 }
    );
  }

  // The invitation renders the template it points at (chosen in the panel);
  // text is NOT copied here, so template edits reach it live unless the couple
  // later edits this invitation by hand.
  const templates = await prisma.invitationTemplate.findMany({
    where: { weddingId: auth.session.weddingId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, version: true, content: true, publishedAt: true },
  });
  const template = parsed.data.templateId
    ? (templates.find((t) => t.id === parsed.data.templateId) ?? null)
    : pickTemplate(templates, null);
  if (parsed.data.templateId && !template) {
    return NextResponse.json({ error: "template not found" }, { status: 404 });
  }

  const invitation = await prisma.$transaction(async (tx) => {
    // Stamp the order the guests were picked in (the create form sends the
    // ids in click order): their names print in this order unless the
    // couple reorders them in the invitation editor.
    await Promise.all(
      parsed.data.guestIds.map((guestId, index) =>
        tx.guest.update({
          where: { id: guestId },
          data: { invitationOrder: index },
        })
      )
    );
    const created = await tx.invitation.create({
      data: {
        weddingId: auth.session.weddingId,
        title: parsed.data.title.trim(),
        acceptedPhones: buildAcceptedPhones(guests),
        guests: { connect: guests.map((g) => ({ id: g.id })) },
        templateId: template?.id ?? null,
        // Text comes from the template at render time; only explicit
        // per-invitation edits are stored here.
        content: undefined,
      },
      include: {
        guests: { select: GUEST_PLATE_SELECT, orderBy: INVITATION_GUEST_ORDER },
      },
    });
    return created;
  });

  return NextResponse.json(
    {
      invitation: {
        ...invitation,
        guests: plateGuests(invitation.guests),
      },
    },
    { status: 201 }
  );
}