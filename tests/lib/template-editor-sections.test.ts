import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECTION_KEYS } from "../../src/lib/invitation";
import { messages } from "../../src/lib/i18n";

const src = (rel: string) =>
  readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");

/**
 * One invitation renderer for the guest page AND both previews.
 *
 * The previews used to be hand-written copies of the invitation. They drifted:
 * they dropped sections, clamped the text (`line-clamp-2`), and showed a fake
 * one-line RSVP with no allergies, so the couple was judging an invitation the
 * guest would never receive. The rule these tests pin is structural: the
 * previews must MOUNT the guest renderer, never re-describe it.
 */
describe("invitation preview fidelity", () => {
  const editor = src("components/invitation/TemplateEditor.tsx");
  const page = src("components/invite/InvitationPage.tsx");
  const detail = src("components/invitations/InvitationDetail.tsx");
  const sheet = src("components/invite/InvitationSheet.tsx");

  it("previews mount the guest renderer instead of a copy", () => {
    expect(editor).toContain("<InvitationSheet");
    expect(detail).toContain("<InvitationSheet");
    expect(page).toContain("<InvitationSheet");
  });

  it("only the sheet renders guest-facing invitation markup", () => {
    // Labels, the map embed and the RSVP cards belong to the sheet alone: if
    // they reappear in a preview, that preview is a copy again. The detail
    // modal keeps its own *editor* form, so it is judged on the guest bits:
    // no map embed, no guest card, no clamped text.
    for (const [name, text] of [
      ["TemplateEditor", editor],
      ["InvitationPage", page],
    ] as const) {
      expect(text, name).not.toContain("inv.directionsTitle");
      expect(text, name).not.toContain("inv.dateLabel");
      expect(text, name).not.toContain("<iframe");
      expect(text, name).not.toContain("<GuestCard");
      expect(text, name).not.toContain("line-clamp");
    }
    expect(detail).not.toContain("<iframe");
    expect(detail).not.toContain("<GuestCard");
    expect(detail).not.toContain("line-clamp");
    expect(sheet).toContain("inv.directionsTitle");
    expect(sheet).toContain("<GuestCard");
  });

  it("renders every section through the same gate", () => {
    const gated = [...sheet.matchAll(/sec\(\s*"([a-zA-Z]+)"/g)].map((m) => m[1]);
    expect(new Set(gated).size).toBe(SECTION_KEYS.length);
    for (const key of SECTION_KEYS) expect(gated, key).toContain(key);
  });

  it("has exactly one switch, inside the preview chrome", () => {
    expect(editor.match(/<SectionToggle/g) ?? []).toHaveLength(1);
    const toggleAt = editor.indexOf("<SectionToggle");
    expect(toggleAt).toBeGreaterThan(editor.indexOf("const previewChrome"));
    expect(toggleAt).toBeLessThan(editor.indexOf("const previewView"));
    expect(editor).toContain("chrome={previewChrome}");
  });

  it("gives every switch a label in both locales", () => {
    const labels = [...editor.matchAll(/([a-zA-Z]+):\s*"tpl\.section\.([a-zA-Z]+)"/g)];
    expect(labels).toHaveLength(SECTION_KEYS.length);
    for (const key of SECTION_KEYS) {
      const id = `tpl.section.${key}`;
      expect(editor).toContain(`"${id}"`);
      for (const locale of ["es", "en"] as const) {
        expect(messages[locale][id], `${locale}:${id}`).toBeTruthy();
        expect(messages[locale][id]).not.toBe(id);
      }
    }
  });

  it("keeps the switch when the section is hidden or empty", () => {
    const chrome = editor.slice(
      editor.indexOf("const previewChrome"),
      editor.indexOf("const previewView")
    );
    expect(chrome.indexOf("<SectionToggle")).toBeLessThan(
      chrome.indexOf("tpl.sectionHidden")
    );
    expect(chrome).toContain("tpl.sectionEmpty");
    // The sheet must call the chrome even when it has no body to show.
    expect(sheet).toContain("state");
  });

  it("previews the venue and the map the guest gets", () => {
    expect(sheet).toContain("inv.venueLabel");
    expect(sheet).toContain("inv.mapTitle");
    expect(editor).toContain("initialVenue");
    expect(detail).toContain("templateMapUrl");
  });

  it("renders the map inside the directions section, not after accommodation", () => {
    const directionsBodyAt = sheet.indexOf("const directionsBody");
    expect(directionsBodyAt).toBeGreaterThan(-1);
    const body = sheet.slice(directionsBodyAt, sheet.indexOf("return (", directionsBodyAt));
    expect(body).toContain("{mapNode}");
    expect(body).toContain("{directionsNode}");
    // And the section gate wraps that combined body.
    expect(sheet).toContain('sec("directions", directionsBody)');
    expect(sheet).not.toContain("{mapNode}\n          </div>");
  });

  it("renders date, time and venue in the countdown's serif font", () => {
    expect(sheet).toContain('detail(t("inv.dateLabel"), content.date, true)');
    expect(sheet).toContain('detail(t("inv.timeLabel"), content.time, true)');
    expect(sheet).toContain('detail(t("inv.venueLabel"), content.venue, true)');
    expect(sheet).toContain('className="inv-serif');
  });

  it("shows the editable bank-help text under the account, with the i18n default as fallback", () => {
    expect(sheet).toContain('content.bankHelp?.trim() ? content.bankHelp : t("inv.bankHelp")');
    expect(editor).toContain('id="bankHelp"');
    expect(editor).toContain("bankHelp: draft.bankHelp");
  });

  it("lets the couple rename the template being edited", () => {
    expect(editor).toContain('id="template-name"');
    expect(editor).toContain("name: name.trim() || undefined");
  });

  it("never lets the whitelist reach zero", () => {
    // An empty list means "show everything" on the public page, so removing
    // the last section would silently un-hide the whole invitation.
    expect(editor).toContain("d.sections.length === 1");
  });

  it("fills the invitation editor's blank text from the selected template", () => {
    expect(detail).toContain("fillInvitationContentFromTemplate(invitation.content, templateContent)");
    const manager = src("components/invitations/InvitationsManager.tsx");
    expect(manager).toContain("templateContent={detail.templateContent}");
    const panelPage = src("app/(panel)/invitaciones/page.tsx");
    expect(panelPage).toContain("templateContent,");
    expect(panelPage).toContain("content: normalizeTemplateContent(content)");
  });

  it("shows each card's selected template, not the dropdown's first option", () => {
    const manager = src("components/invitations/InvitationsManager.tsx");
    expect(manager).toContain("value={templateOf[inv.id] ?? inv.templateId ?? \"\"}");
    expect(manager).toContain(
      '{(templateOf[inv.id] ?? inv.templateId ?? "") === "" && ('
    );
    // A card created locally keeps its template (and empty-unset option).
    expect(manager).toContain("templateId: createdTemplateId");
  });

  it("titles the preview with the couple's real names, not the invitation title", () => {
    expect(detail).not.toContain("content.titleA || invitation.title");
    expect(detail).toContain("titleA: content.titleA || coupleNameA");
    expect(detail).toContain("coupleNameA,\n      coupleNameB,");
    const manager = src("components/invitations/InvitationsManager.tsx");
    expect(manager).toContain("coupleNameA={coupleNameA}");
    const panelPage = src("app/(panel)/invitaciones/page.tsx");
    expect(panelPage).toContain("coupleNameA: true");
    expect(panelPage).toContain("coupleNameA={wedding?.coupleNameA ?? \"\"}");
  });
});
