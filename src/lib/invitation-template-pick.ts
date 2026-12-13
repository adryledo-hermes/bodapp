export interface TemplateRef {
  id: string;
  name: string;
  version: number;
  content: unknown;
  publishedAt: Date | null;
}

/**
 * Pick the template an invitation renders: the one it points at, else the
 * first template by name for the wedding (deterministic fallback for rows that
 * predate per-invitation templates), else null when the wedding has none.
 */
export function pickTemplate<T extends TemplateRef>(
  templates: T[],
  templateId: string | null | undefined
): T | null {
  if (templates.length === 0) return null;
  if (templateId) {
    const chosen = templates.find((t) => t.id === templateId);
    if (chosen) return chosen;
  }
  return templates.slice().sort((a, b) => a.name.localeCompare(b.name))[0];
}
