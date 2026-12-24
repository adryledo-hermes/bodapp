import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (rel: string) =>
  readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
const file = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

/**
 * The envelope opening, pinned structurally (the component cannot be
 * imported in the unit tier): ONE continuous rAF timeline (~4.2s,
 * overlapping smoothstep windows — wax crack → flap unfold → card glide
 * → camera zoom to full viewport → invitation cross-dissolve landing
 * inside the page), real 3D cotton paper & poured wax relief textures
 * (no bubble circles), two-fragment SVG fracture, template-derived
 * colours, reduced-motion and no-JS fallbacks.
 */
describe("envelope opening: sequence and interaction", () => {
  const intro = src("components/invite/EnvelopeIntro.tsx");

  it("runs ONE continuous rAF timeline with overlapping windows (~4.2s total)", () => {
    expect(intro).toContain("OPEN_DURATION_MS = 4200");
    expect(intro).toContain("window.requestAnimationFrame(tick)");
    expect(intro).toContain("function seg(t: number, a: number, b: number)");
    // Overlapping windows: crack → flap → rise → zoom → reveal, each
    // starting before the previous one ends (blended, not queued).
    expect(intro).toContain("seg(progress, 0, 0.11)"); // crack
    expect(intro).toContain("seg(progress, 0.08, 0.34)"); // flap
    expect(intro).toContain("seg(progress, 0.3, 0.54)"); // card rise
    expect(intro).toContain("seg(progress, 0.46, 0.92)"); // zoom push-in
    expect(intro).toContain("seg(progress, 0.8, 1)"); // reveal while zoom lands
    // Continuous interpolation instead of discrete stage switches.
    expect(intro).toContain("calc(${num(60 * (1 - zoom))}% + ${num(120 * zoom)}vw)");
    expect(intro).toContain("calc(${num(60 * (1 - zoom))}% + ${num(130 * zoom)}dvh)");
    expect(intro).toContain("rotateX(${num(flapAngle)}deg)");
    expect(intro).not.toContain("type Stage");
    expect(intro).not.toContain("TIMELINE");
    expect(intro).not.toContain("setTimeout(() => setStage");
  });

  it("guards against repeated taps and disables the seal once broken", () => {
    expect(intro).toContain("if (progress > 0) return");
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
    expect(intro).toContain("lerp(-5 * crack, -13, drift)"); // crack → drift rotation
    expect(intro).toContain("rotate(${num(dir * rot)}deg)");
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
    expect(intro).toContain("envelopePaletteFor(primary, accent, background, text)");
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
    expect(page).toContain("text={textColor}");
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
