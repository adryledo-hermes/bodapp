/**
 * Pure helpers for the invitations manager. No React/Next imports here so this
 * module is unit-testable and free of server/client concerns.
 */

/** Minimal guest shape when grouping guests into an invitation. */
export interface InviteeGuest {
  id: string;
  fullName: string;
  phone: string | null;
}

/**
 * Build the acceptedPhones list for a personalised invitation from its guests:
 * every guest's phone, deduplicated and ordered by guest arrival. Only phones
 * present on this bridge get OTP access (multi-phone per invitation).
 */
export function buildAcceptedPhones(guests: InviteeGuest[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const g of guests) {
    const phone = g.phone?.trim();
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    result.push(phone);
  }
  return result;
}

/**
 * Whether at least one guest on the invitation has a phone number. Without
 * one, no guest can pass the phone-gated OTP access, so the invitation must
 * not be sendable at all.
 */
export function invitationHasPhone(
  guests: Array<{ phone: string | null | undefined }>
): boolean {
  return guests.some((g) => (g.phone ?? "").trim().length > 0);
}

/**
 * How an invitation's guests are ordered wherever they are listed (panel
 * card, detail editor, public page): the couple's hand-set
 * `invitationOrder` first, creation time as the tiebreak for rows never
 * ordered by hand. Prisma accepts this array shape for nested and flat
 * `orderBy` alike.
 */
export const INVITATION_GUEST_ORDER: Array<
  { invitationOrder: "asc" } | { createdAt: "asc" }
> = [{ invitationOrder: "asc" }, { createdAt: "asc" }];

/** One reachable recipient of an invitation send: a phone-bearing guest. */
export interface SendRecipient {
  guestId: string;
  /** Display name as handed in (panel plates already resolved the name in
   *  invitation, so this is what the couple sees on the invitation). */
  name: string;
  phone: string;
}

/**
 * The distinct phone numbers an invitation can be sent to, in invitation
 * order. Guests sharing one number collapse to the first of them — sending
 * twice to the same wa.me number would be a duplicate, and the picker the
 * couple gets when there are several numbers lists each number once.
 */
export function sendRecipients(
  guests: Array<{ id: string; fullName: string; phone: string | null | undefined }>
): SendRecipient[] {
  const seen = new Set<string>();
  const result: SendRecipient[] = [];
  for (const g of guests) {
    const phone = g.phone?.trim();
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    result.push({ guestId: g.id, name: g.fullName, phone });
  }
  return result;
}