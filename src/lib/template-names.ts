/** Longest accepted template name, in characters. */
export const TEMPLATE_NAME_MAX = 60;

/** Trim/collapse a user-supplied template name; null when unusable. */
export function normalizeTemplateName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name || name.length > TEMPLATE_NAME_MAX) return null;
  return name;
}

/** Next version for a template row (1 when it does not exist yet). */
export function nextVersion(current: number | null | undefined): number {
  return typeof current === "number" && current > 0 ? current + 1 : 1;
}
