import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (rel: string) =>
  readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
const file = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

/**
 * The envelope opening, pinned structurally (the component cannot be
 * imported in the unit tier): one deterministic unhurried stage machine
 * (~3.4s total, wax crack → flap unfold → card glide → full-viewport
 * expansion + seamless cross-dissolve), real 3D cotton paper & poured wax
 * relief textures (no bubble circles), two-fragment SVG fracture,
 * template-derived colours, reduced-motion and no-JS fallbacks.
 */
describe("envelope opening: sequence and interaction", () => {
  const intro = src("components/invite/EnvelopeIntro.tsx");

  it("runs the unhurried full-view opening timeline (~3.4s total)", () => {
    expect(intro).toContain('[480, "flap"]');
    expect(intro).toContain('[1300, "rising"]');
    expect(intro).toContain('[2150, "expanding"]');
    expect(intro).toContain('[2750, "revealing"]');
    expect(intro).toContain('[3400, "open"]');
    expect(intro).toContain("transform 460ms"); // fracture separation
    expect(intro).toContain("transform 900ms"); // flap unfold
    expect(intro).toContain("transform 950ms"); // card glide out
    expect(intro).toContain('width: isExpanding ? "120vw" : "60%"');
    expect(intro).toContain('height: isExpanding ? "130dvh" : "60%"');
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

  it("never reintroduces sparks, blur flashes, bubble flecks or stains", () => {
    for (const banned of [
      "sparkFly",
      "SPARKS",
      "backdropFilter",
      "scale(2.35)",
      "animation: sealBroken",
      "paperStains",
      "PAPER_FLECKS",
      "WAX_FLECKS",
    ]) {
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
    expect(intro).toContain("`url(#waxClip-${side})`");
    expect(intro).toContain("WAX_BLOB");
  });

  it("separates the fragments along the crack, then drops them as the flap opens", () => {
    expect(intro).toContain('transformBox: "fill-box"');
    expect(intro).toContain("rotate(${dir * -5}deg)"); // the crack
    expect(intro).toContain("rotate(${dir * -13}deg)"); // settling away
    expect(intro).toContain("drop-shadow(1.5px 2.5px 2.5px");
  });

  it("draws bevelled pocket fold seams and grounds the envelope with a contact shadow", () => {
    expect(intro).toContain('d="M 0 0 L 150 110 L 300 0"');
    expect(intro).toContain("soft contact shadow grounding the envelope");
  });
});

describe("envelope opening: template colour integration & realistic textures", () => {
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

  it("hands the active template colours and background in and renders the sheet unchanged", () => {
    expect(page).toContain("primary={primary}");
    expect(page).toContain("accent={accent}");
    expect(page).toContain("background={background}");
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
    expect(intro).toContain("color: accent");
  });

  it("stamps a refined botanical sprig in 3D relief inside the recessed wax well", () => {
    expect(intro).not.toContain("<text");
    expect(intro).toContain('id="waxPoolGrad"');
    expect(intro).toContain('id="waxWellGrad"');
    expect(intro).toContain("MOTIF_STEM");
    expect(intro).toContain("MOTIF_LEAVES");
  });

  it("uses 3D bump-lit cotton paper and satin beeswax filters (zero stretched dots)", () => {
    expect(intro).toContain('id="paperTooth"');
    expect(intro).toContain('id="paperWeave"');
    expect(intro).toContain('id="waxSurface"');
    expect(intro).toContain("<feDiffuseLighting");
    expect(intro.match(/\{paperTextureOverlay\}/g)).toHaveLength(3);
  });
});
