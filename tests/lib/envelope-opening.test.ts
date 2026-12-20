import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (rel: string) =>
  readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
const file = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

/**
 * The envelope opening, pinned structurally (the component cannot be
 * imported in the unit tier): one deterministic stage machine with the
 * spec's timings, a real two-fragment SVG fracture, template-derived
 * colours, reduced-motion and no-JS fallbacks — and none of the previous
 * implementation's sparks/blur/zoom effects.
 */
describe("envelope opening: sequence and interaction", () => {
  const intro = src("components/invite/EnvelopeIntro.tsx");

  it("runs the coordinated timeline (~0.3s crack, 0.6s flap, ~1.55s total)", () => {
    expect(intro).toContain('[300, "flap"]');
    expect(intro).toContain('[850, "rising"]');
    expect(intro).toContain('[1550, "open"]');
    expect(intro).toContain("transform 340ms"); // fracture separation
    expect(intro).toContain("transform 600ms"); // flap rotation
    expect(intro).toContain("transform 550ms"); // card rise
  });

  it("guards against repeated taps and disables the seal once broken", () => {
    expect(intro).toContain('if (stage !== "sealed") return');
    expect(intro).toContain("disabled={sealBroken}");
    expect(intro).toContain('aria-label={t("inv.envelopeOpenAria")}');
    expect(intro).toContain("focus-visible:ring-2"); // visible keyboard focus
  });

  it("collapses to a short fade under reduced motion", () => {
    expect(intro).toContain('window.matchMedia("(prefers-reduced-motion: reduce)")');
    expect(intro).toContain("REDUCED_OPEN_MS");
    const globals = src("app/globals.css");
    expect(globals).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("keeps the invitation reachable without JS (noscript) or animation", () => {
    expect(intro).toContain('id="invitation-content"');
    expect(intro).toContain("#envelope-intro{display:none!important}");
    expect(intro).toContain("#invitation-content{display:block!important}");
  });

  it("never reintroduces sparks, blur flashes or the zooming card", () => {
    for (const banned of ["sparkFly", "SPARKS", "backdropFilter", "scale(2.35)", 'animation: sealBroken', "paperStains"]) {
      expect(intro, banned).not.toContain(banned);
    }
    const globals = src("app/globals.css");
    expect(globals).not.toContain("sparkFly");
    expect(globals).not.toContain("sealPulse");
  });
});

describe("envelope opening: wax fracture geometry", () => {
  const intro = src("components/invite/EnvelopeIntro.tsx");

  it("builds the seal from two fragments clipped by the fracture line", () => {
    expect(intro).toContain('id="waxClip-left"');
    expect(intro).toContain('id="waxClip-right"');
    expect(intro).toContain("clipPath={`url(#waxClip-${side})`}");
    expect(intro).toContain("WAX_BLOB");
  });

  it("separates the fragments only slightly, then drops them as the flap opens", () => {
    expect(intro).toContain("transformBox: \"fill-box\"");
    expect(intro).toContain("rotate(${dir * -6}deg)"); // the crack
    expect(intro).toContain("rotate(${dir * -14}deg)"); // settling away
    // Each fragment carries its own shadow so the split reads as thickness.
    expect(intro).toContain("drop-shadow(2px 3px 3px");
  });

  it("draws the pocket fold seams and grounds the envelope with a contact shadow", () => {
    expect(intro).toContain('d="M 0 0 L 150 110 L 300 0"');
    expect(intro).toContain("soft contact shadow grounding the envelope");
  });
});

describe("envelope opening: template colour integration", () => {
  const intro = src("components/invite/EnvelopeIntro.tsx");
  const page = src("components/invite/InvitationPage.tsx");

  it("derives every envelope colour from the template palette", () => {
    expect(intro).toContain("envelopePaletteFor(primary, accent)");
    expect(intro).toContain("palette.paper");
    expect(intro).toContain("palette.flap");
    expect(intro).toContain("palette.liner");
    expect(intro).toContain("palette.wax");
    expect(intro).toContain("palette.ink");
  });

  it("hands the active template colours in and renders the sheet unchanged", () => {
    expect(page).toContain("primary={primary}");
    expect(page).toContain("accent={accent}");
    expect(page).toContain("content.colors.primary");
    expect(page).toContain("content.colors.accent");
    expect(page).toContain("<InvitationSheet");
    expect(file("src/lib/color.ts")).toContain("export function envelopePaletteFor");
  });

  it("prints the couple initials and wedding date on the envelope front, in the accent", () => {
    expect(page).toContain("envelopeDate={cardDate}");
    expect(intro).toContain("envelopeDate?: string");
    expect(intro).toContain("{coupleInitials}");
    expect(intro).toContain("{envelopeDate}");
    expect(intro).toContain("style={{ color: accent }}");
  });

  it("stamps a botanical sprig in the wax instead of the initials", () => {
    // The wax carries an embossed flower + veined leaf motif (dark groove
    // offset down-left, bright ridge up-right) — no text in the seal.
    expect(intro).not.toContain("<text");
    expect(intro).toContain("MOTIF_PATHS");
    expect(intro).toContain("MOTIF_GROOVE");
    expect(intro).toContain('transform="translate(-1.2 1.7)"');
    expect(intro).toContain('transform="translate(1.4 -1.4)"');
  });

  it("textures the envelope paper and the poured wax", () => {
    expect(intro).toContain('id="paperFlecks"');
    expect(intro).toContain('id="waxGrain"');
    expect(intro).toContain("PAPER_FLECKS");
    expect(intro).toContain("WAX_FLECKS");
    expect(intro.match(/\{paperFleckOverlay\}/g)).toHaveLength(3);
  });
});
