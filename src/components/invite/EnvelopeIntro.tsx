"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { envelopePaletteFor, mixHex, withAlpha } from "@/lib/color";
import { translate, type Locale } from "@/lib/i18n";

/**
 * EnvelopeIntro — a sealed wedding envelope the guest opens by tapping the
 * wax seal. Colours derive from the active template (see
 * `envelopePaletteFor` in lib/color.ts): the envelope is the template
 * primary, and the wax seal plus the initials + date printed on the pocket
 * front are the accent. Nothing here is a fixed palette, so restyling the
 * template restyles the envelope.
 *
 * Flat z-index stacking (no preserve-3d): back z1 · card z2 · pocket z3 ·
 * flap z4→z1 (swapped as it passes edge-on) · seal z5. The scene aspect is
 * 1.5:1 and the flap tip meets the pocket V at 55% height, where the seal
 * sits; the card's top (35%) lies where the flap triangle is ~64% wide, so
 * it stays fully hidden until it rises.
 *
 * Sequence from the tap (~1.55s total, overlapping stages):
 *     0ms  wax cracks — two clipped fragments ease apart over the paper
 *   300ms  fragments settle/drop away as the flap rotates 180° (600ms,
 *          z-index swaps 4→1 at ~90°, 300ms in)
 *   850ms  the invitation card rises out of the pocket (550ms)
 *  1300ms  the whole scene fades (250ms)
 *  1550ms  hand over to the real invitation (fadeInUp)
 * Reduced motion collapses this to a short fade; no-JS (see the noscript
 * style at the bottom) skips the envelope entirely. The invitation is
 * always in the DOM — hidden behind the overlay until opened.
 */

interface EnvelopeIntroProps {
  primary: string;
  accent: string;
  coupleTitle: string;
  /** Optional short date line for the card (e.g. "12 · septiembre · 2026"). */
  cardDate?: string;
  /** The wedding date printed on the envelope pocket, under the initials. */
  envelopeDate?: string;
  locale: Locale;
  /** Rendered once the envelope sequence completes. */
  children: React.ReactNode;
}

type Stage =
  | "sealed"
  | "broken" //     0ms   seal fractures into two fragments
  | "flap" //       300ms flap rotating (600ms), fragments dropping away
  | "flapBehind" // 600ms flap past ~90° → z-index 4→1
  | "rising" //     850ms card emerging from the pocket (550ms)
  | "fading" //     1300ms scene fades out (250ms)
  | "open"; //      1550ms invitation revealed

const FLAP_MS = 300; // applied half of the rotation when the z-index swaps
const TIMELINE: Array<[number, Stage]> = [
  [300, "flap"],
  [300 + FLAP_MS, "flapBehind"],
  [850, "rising"],
  [1300, "fading"],
  [1550, "open"],
];
const REDUCED_OPEN_MS = 220;

export default function EnvelopeIntro({
  primary,
  accent,
  coupleTitle,
  cardDate,
  envelopeDate,
  locale,
  children,
}: EnvelopeIntroProps) {
  const [stage, setStage] = useState<Stage>("sealed");
  const timers = useRef<number[]>([]);
  const contentRef = useRef<HTMLDivElement>(null);
  const t = useCallback((key: string) => translate(locale, key), [locale]);
  const palette = envelopePaletteFor(primary, accent);

  // Handmade-paper speckle (fine filter grain + deterministic flecks),
  // shared by every envelope piece so the texture reads as one sheet.
  const paperFleckOverlay = (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden
    >
      <rect width="100" height="100" filter="url(#paperFlecks)" opacity="0.7" />
      {PAPER_FLECKS.map((f, i) => (
        <circle
          key={i}
          cx={f.x}
          cy={f.y}
          r={f.r}
          fill={f.light ? "#ffffff" : palette.edge}
          opacity={f.light ? 0.1 : 0.16}
        />
      ))}
    </svg>
  );

  useEffect(() => {
    return () => {
      timers.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const isOpen = stage === "open";

  // Move focus to the invitation once revealed so keyboard/AT users land on
  // the content, not on the (now unmounted) seal button.
  useEffect(() => {
    if (isOpen) contentRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  const handleTap = useCallback(() => {
    if (stage !== "sealed") return; // rapid taps cannot restart the sequence

    // Reduced motion: keep the seal interaction, replace the choreography
    // with a short fade straight to the invitation.
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setStage("fading");
      timers.current.push(window.setTimeout(() => setStage("open"), REDUCED_OPEN_MS));
      return;
    }

    setStage("broken");
    for (const [ms, next] of TIMELINE) {
      timers.current.push(window.setTimeout(() => setStage(next), ms));
    }
  }, [stage]);

  const flapOpen = stage === "flap" || stage === "flapBehind" || stage === "rising" || stage === "fading";
  const flapBehind = stage === "flapBehind" || stage === "rising" || stage === "fading";
  const cardUp = stage === "rising" || stage === "fading";
  const sealBroken = stage !== "sealed";
  const fragmentsGone = flapOpen; // fragments drop away while the flap opens

  // Couple initials printed on the envelope pocket: "María & Pedro" → "M/P"
  // (only when the names are actually available).
  const coupleInitials = coupleTitle
    .split(/[\s&]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("/");

  const fragmentStyle = (side: "left" | "right"): React.CSSProperties => {
    const dir = side === "left" ? -1 : 1;
    const base: React.CSSProperties = {
      transformBox: "fill-box",
      transformOrigin: side === "left" ? "85% 50%" : "15% 50%",
      // Per-fragment shadow: once cracked, each piece shadows the paper (and
      // the split edge) like a raised piece of wax, not a printed split.
      filter: `drop-shadow(2px 3px 3px ${withAlpha(palette.edge, 0.35)})`,
      transition:
        "transform 340ms cubic-bezier(0.25, 0.7, 0.3, 1), opacity 320ms ease-in-out",
    };
    if (stage === "sealed") return { ...base, transform: "none", opacity: 1 };
    if (fragmentsGone) {
      return {
        ...base,
        transform: `translate(${dir * 16}px, 13px) rotate(${dir * -14}deg)`,
        opacity: 0,
      };
    }
    // Cracked: the halves ease a few millimetres apart along the fracture.
    // Translation dominates (rotation only a hint) so the split stays an
    // even, irregular gap rather than hinging open like a wedge.
    return {
      ...base,
      transform: `translate(${dir * 7}px, 3px) rotate(${dir * -6}deg)`,
      opacity: 1,
    };
  };

  const stripes = `repeating-linear-gradient(45deg, ${withAlpha(palette.edge, 0.22)} 0px, ${withAlpha(palette.edge, 0.22)} 1.5px, transparent 1.5px, transparent 11px)`;

  return (
    <>
      {/* The invitation is always mounted; the envelope overlays it until
          opened. With JS disabled the noscript style below removes the
          overlay and shows the invitation directly. */}
      <div
        ref={contentRef}
        id="invitation-content"
        tabIndex={-1}
        className={isOpen ? "animate-fadeInUp outline-none" : "outline-none"}
        style={isOpen ? undefined : { display: "none" }}
      >
        {children}
      </div>

      {!isOpen && (
        <div
          id="envelope-intro"
          className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden px-5 select-none"
          style={{
            background: `radial-gradient(circle at 50% 20%, ${mixHex(palette.backdrop, "#ffffff", 0.7)} 0%, ${palette.backdrop} 62%, ${mixHex(palette.backdrop, palette.edge, 0.82)} 100%)`,
            opacity: stage === "fading" ? 0 : 1,
            transition: "opacity 250ms ease-in-out",
            pointerEvents: stage === "fading" ? "none" : "auto",
          }}
        >
          {/* Subtle paper-fibre texture (shared by envelope pieces below) */}
          <svg width="0" height="0" className="absolute" aria-hidden>
            <defs>
              <filter id="paperFibers" x="0" y="0" width="100%" height="100%">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.55"
                  numOctaves="4"
                  seed="7"
                  stitchTiles="stitch"
                />
                <feColorMatrix
                  type="matrix"
                  values="0 0 0 0 0.36  0 0 0 0 0.31  0 0 0 0 0.24  0 0 0 0.14 0"
                />
              </filter>
              {/* Fine speckle of handmade paper (dense, randomly oriented) on
                  top of the softer fibre mottle above. */}
              <filter id="paperFlecks" x="0" y="0" width="100%" height="100%">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.9"
                  numOctaves="2"
                  seed="4"
                  stitchTiles="stitch"
                />
                <feColorMatrix
                  type="matrix"
                  values="0 0 0 0 0.30  0 0 0 0 0.22  0 0 0 0 0.12  0 0 0 0.30 0"
                />
              </filter>
            </defs>
          </svg>

          {/* Welcome heading + hint */}
          <h1
            className="inv-serif mb-1 text-center text-4xl font-normal italic tracking-wide sm:text-5xl"
            style={{ color: palette.ink }}
          >
            {t("inv.envelopeWelcome")}
          </h1>
          <p
            id="envelope-hint"
            className="mb-10 text-center text-xs uppercase tracking-[0.22em] transition-opacity duration-500"
            style={{
              color: withAlpha(palette.ink, 0.65),
              opacity: stage === "sealed" ? 1 : 0,
            }}
          >
            {t("inv.envelopeHint")}
          </p>

          {/* ——— Envelope scene ——— */}
          <div
            className="relative w-full max-w-md"
            style={{
              perspective: "1400px",
              aspectRatio: "1.5 / 1",
              // Keep the whole envelope in view on short viewports too.
              width: "min(100%, calc((100dvh - 12rem) * 1.5))",
            }}
          >
            {/* z-1: rear panel (liner seen once the flap is open) */}
            <div
              className="absolute inset-0 z-[1] overflow-hidden rounded-md"
              style={{
                background: `${stripes}, linear-gradient(160deg, ${palette.liner} 0%, ${palette.back} 100%)`,
                border: `1px solid ${withAlpha(palette.edge, 0.18)}`,
                boxShadow: `inset 0 10px 30px ${withAlpha(palette.edge, 0.28)}, 0 1px 0 rgba(255,255,255,.6)`,
              }}
            >
              {paperFleckOverlay}
            </div>

            {/* z-2: invitation card, rises out of the pocket */}
            <div
              className="absolute left-1/2 z-[2] overflow-hidden rounded-[3px]"
              style={{
                top: "35%",
                width: "60%",
                aspectRatio: "1.5 / 1",
                background: `linear-gradient(175deg, ${mixHex(palette.card, "#ffffff", 0.5)} 0%, ${palette.card} 60%, ${mixHex(palette.card, palette.paperDeep, 0.8)} 100%)`,
                boxShadow: `0 1px 2px ${withAlpha(palette.edge, 0.15)}, 0 14px 38px ${withAlpha(palette.edge, 0.32)}`,
                transform: cardUp
                  ? "translateX(-50%) translateY(-52%)"
                  : "translateX(-50%) translateY(0)",
                transition: "transform 550ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full opacity-40"
                aria-hidden
              >
                <rect width="100%" height="100%" filter="url(#paperFibers)" />
              </svg>
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-center">
                <p
                  className="text-[9px] uppercase tracking-[0.38em]"
                  style={{ color: withAlpha(palette.ink, 0.62) }}
                >
                  {t("inv.invitation")}
                </p>
                <div className="h-px w-10" style={{ backgroundColor: palette.wax }} />
                <p
                  className="inv-serif italic"
                  style={{
                    fontSize: "clamp(15px, 4.4vw, 22px)",
                    color: palette.ink,
                  }}
                >
                  {coupleTitle}
                </p>
                {cardDate && (
                  <p
                    className="text-[9px] uppercase tracking-[0.2em]"
                    style={{ color: withAlpha(palette.ink, 0.62) }}
                  >
                    {cardDate}
                  </p>
                )}
              </div>
            </div>

            {/* z-3: front pocket with V-fold */}
            <div
              className="absolute inset-0 z-[3] rounded-md"
              style={{
                background: `linear-gradient(173deg, ${palette.paper} 0%, ${mixHex(palette.paper, palette.paperDeep, 0.55)} 55%, ${palette.paperDeep} 100%)`,
                clipPath: "polygon(0 0, 50% 55%, 100% 0, 100% 100%, 0 100%)",
                filter: `drop-shadow(0 18px 28px ${withAlpha(palette.edge, 0.3)})`,
              }}
            >
              {/* side fold shadows */}
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(115deg, ${withAlpha(palette.edge, 0.16)} 0%, transparent 26%)`,
                  clipPath: "polygon(0 0, 50% 55%, 0 100%)",
                }}
              />
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(245deg, ${withAlpha(palette.edge, 0.16)} 0%, transparent 26%)`,
                  clipPath: "polygon(100% 0, 50% 55%, 100% 100%)",
                }}
              />
              {/* pocket seams: crisp fold lines from the top corners to the
                  centre point the flap tip meets */}
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 300 200"
                preserveAspectRatio="none"
                aria-hidden
              >
                <path
                  d="M 0 0 L 150 110 L 300 0"
                  fill="none"
                  stroke={withAlpha(palette.edge, 0.42)}
                  strokeWidth="1.6"
                  vectorEffect="non-scaling-stroke"
                />
                {/* soft crinkles in the handmade paper, away from the folds */}
                <path d="M 18 128 Q 52 118 84 132" fill="none" stroke={withAlpha(palette.edge, 0.16)} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
                <path d="M 205 122 Q 238 112 272 124" fill="none" stroke={withAlpha(palette.edge, 0.13)} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
                <path d="M 96 168 Q 132 160 166 170" fill="none" stroke={withAlpha(palette.edge, 0.12)} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
              </svg>
              {paperFleckOverlay}
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden
              >
                <rect width="100%" height="100%" filter="url(#paperFibers)" />
              </svg>
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `radial-gradient(ellipse at 50% 45%, transparent 52%, ${withAlpha(palette.edge, 0.16)} 100%)`,
                }}
              />
              {/* The couple's initials + wedding date, printed on the
                  envelope front in the accent (the palette guarantees the
                  accent stands apart from the primary paper). */}
              {(coupleInitials || envelopeDate) && (
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-[9%] flex flex-col items-center gap-1.5 text-center"
                  style={{ color: accent }}
                >
                  {coupleInitials && (
                    <p
                      className="inv-serif italic leading-none"
                      style={{ fontSize: "clamp(18px, 5vw, 26px)" }}
                    >
                      {coupleInitials}
                    </p>
                  )}
                  {envelopeDate && (
                    <p className="text-[9px] uppercase tracking-[0.3em]">{envelopeDate}</p>
                  )}
                </div>
              )}
            </div>

            {/* z-4 (→1 past edge-on): top triangular flap, two faces */}
            <div
              className="absolute left-0 top-0 w-full"
              style={{
                height: "55%",
                transformOrigin: "top center",
                zIndex: flapBehind ? 1 : 4,
                transform: flapOpen ? "rotateX(180deg)" : "rotateX(0deg)",
                transition:
                  "transform 600ms cubic-bezier(0.45, 0, 0.25, 1), z-index 0s",
                filter: `drop-shadow(0 10px 16px ${withAlpha(palette.edge, 0.26)})`,
              }}
            >
              {/* front face */}
              <div
                className="absolute inset-0"
                style={{
                  clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                  background: `linear-gradient(180deg, ${mixHex(palette.flap, "#ffffff", 0.25)} 0%, ${palette.flap} 55%, ${palette.paperDeep} 100%)`,
                  backfaceVisibility: "hidden",
                }}
              >
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `radial-gradient(ellipse at 50% 100%, ${withAlpha(palette.edge, 0.1)}, transparent 45%)`,
                  }}
                />
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden
                >
                  <rect width="100%" height="100%" filter="url(#paperFibers)" />
                </svg>
                {paperFleckOverlay}
              </div>
              {/* back face (the liner, visible once open) */}
              <div
                className="absolute inset-0"
                style={{
                  clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                  background: `${stripes}, linear-gradient(180deg, ${palette.liner} 0%, ${palette.back} 100%)`,
                  transform: "rotateX(180deg)",
                  backfaceVisibility: "hidden",
                }}
              />
            </div>

            {/* z-5: wax seal — two fragments split along a jagged fracture */}
            <div
              className="absolute left-1/2 top-[55%] z-[5]"
              style={{
                transform: "translate(-50%, -50%)",
                pointerEvents: sealBroken ? "none" : "auto",
              }}
            >
              <button
                type="button"
                onClick={handleTap}
                disabled={sealBroken}
                aria-label={t("inv.envelopeOpenAria")}
                aria-describedby="envelope-hint"
                className="relative block cursor-pointer touch-manipulation rounded-full focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-default"
                style={{ width: 72, height: 72 }}
              >
                <svg viewBox="0 0 120 120" width="100%" height="100%">
                  <defs>
                    <radialGradient id="waxGrad" cx="38%" cy="30%" r="78%">
                      <stop offset="0%" stopColor={palette.waxLight} />
                      <stop offset="45%" stopColor={palette.wax} />
                      <stop offset="100%" stopColor={palette.waxDark} />
                    </radialGradient>
                    {/* Fracture halves: each side of the jagged crack line */}
                    <clipPath id="waxClip-left">
                      <polygon points="0,0 70,0 50,30 68,55 48,82 66,120 0,120" />
                    </clipPath>
                    <clipPath id="waxClip-right">
                      <polygon points="70,0 120,0 120,120 66,120 48,82 68,55 50,30" />
                    </clipPath>
                    <clipPath id="waxClip-blob">
                      <path d={WAX_BLOB} />
                    </clipPath>
                    {/* Mottled, matte grain of poured wax over the gradient. */}
                    <filter id="waxGrain" x="0" y="0" width="100%" height="100%">
                      <feTurbulence
                        type="fractalNoise"
                        baseFrequency="0.16"
                        numOctaves="3"
                        seed="11"
                        stitchTiles="stitch"
                      />
                      <feColorMatrix
                        type="matrix"
                        values="0 0 0 0 0.16  0 0 0 0 0.08  0 0 0 0 0.03  0 0 0 0.55 0"
                      />
                    </filter>
                  </defs>
                  {(["left", "right"] as const).map((side) => (
                    <g
                      key={side}
                      clipPath={`url(#waxClip-${side})`}
                      style={fragmentStyle(side)}
                    >
                      <path d={WAX_BLOB} fill="url(#waxGrad)" />
                      {/* Poured-wax surface: mottled grain + tiny pits/specks,
                          clipped to the blob and split by the fracture. */}
                      <g clipPath="url(#waxClip-blob)">
                        <rect width="120" height="120" filter="url(#waxGrain)" opacity="0.55" />
                        {WAX_FLECKS.map((f, i) => (
                          <circle
                            key={i}
                            cx={f.x}
                            cy={f.y}
                            r={f.r}
                            fill={f.light ? palette.waxLight : palette.waxDark}
                            opacity={f.light ? 0.16 : 0.18}
                          />
                        ))}
                      </g>
                      {/* Fracture face: a shaded/struck edge along the split
                          so each piece reads with thickness, not as a
                          printed slice. Clipped to its own fragment. */}
                      <path
                        d="M 70 0 L 50 30 L 68 55 L 48 82 L 66 120"
                        fill="none"
                        stroke={side === "left" ? palette.waxDark : palette.waxLight}
                        strokeWidth={side === "left" ? 4 : 3.5}
                        opacity={side === "left" ? 0.32 : 0.28}
                      />
                      <circle
                        cx="60"
                        cy="60"
                        r="33"
                        fill="none"
                        stroke={palette.waxDark}
                        strokeWidth="1.6"
                        opacity="0.6"
                      />
                      <ellipse
                        cx="46"
                        cy="38"
                        rx="16"
                        ry="10"
                        fill="#ffffff"
                        opacity="0.1"
                        transform="rotate(-24 46 38)"
                      />
                      {/* Botanical sprig stamped into the wax in relief (no
                          ink): the dark groove sits down-left, the bright
                          ridge up-right, so the motif reads through light
                          and shadow alone. Flower head upper-left-of-centre,
                          one large veined leaf lower-right, and a long
                          diagonal groove leading away to the lower-left. */}
                      <g aria-hidden>
                        <g transform="translate(-1.2 1.7)" fill="none" stroke={palette.waxDark} strokeWidth="3" strokeLinecap="round" opacity="0.85">
                          {MOTIF_PATHS.map((d, i) => (
                            <path key={i} d={d} />
                          ))}
                          <path d={MOTIF_GROOVE} strokeWidth="4.4" opacity="0.8" />
                        </g>
                        <g transform="translate(1.4 -1.4)" fill="none" stroke={palette.waxLight} strokeWidth="2.1" strokeLinecap="round" opacity="0.55">
                          {MOTIF_PATHS.map((d, i) => (
                            <path key={i} d={d} />
                          ))}
                          <path d={MOTIF_GROOVE} strokeWidth="3" />
                        </g>
                      </g>
                    </g>
                  ))}
                </svg>
              </button>
            </div>
          </div>

          {/* soft contact shadow grounding the envelope on the backdrop */}
          <div
            aria-hidden
            className="mt-5 h-3.5 w-full max-w-md rounded-full blur-md"
            style={{
              width: "min(100%, calc((100dvh - 12rem) * 1.5))",
              background: withAlpha(palette.edge, 0.28),
            }}
          />
        </div>
      )}

      <noscript>
        <style>{`#envelope-intro{display:none!important}#invitation-content{display:block!important}`}</style>
      </noscript>
    </>
  );
}

/**
 * Deterministic fleck fields for the handmade-paper and poured-wax
 * textures: tiny seeded pseudo-random specks (same on server and
 * client, so SSR never mismatches), light and dark, no direction.
 */
const seededFlecks = (seed: number, count: number, spread: number) => {
  let s = seed;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  return Array.from({ length: count }, () => ({
    x: rnd() * spread,
    y: rnd() * spread,
    r: 0.35 + rnd() * 1.05,
    light: rnd() > 0.52,
  }));
};

/** Specks over a 0–100 field (the paper fleck overlays' viewBox). */
const PAPER_FLECKS = seededFlecks(7, 90, 100);
/** Pits/specks over the wax seal's 0–120 field. */
const WAX_FLECKS = seededFlecks(23, 42, 120).map((f) => ({ ...f, x: f.x, y: f.y }));

/**
 * The wax sprig, in the seal's 120×120 field: a hand-stamped flower head
 * (six unequal pointed petals radiating from a knot) upper-left, one
 * large pointed-oval leaf with a raised central vein lower-right, and
 * the faint stem joining them. Stroke-only — rendered twice, offset
 * dark/light, so it reads as embossed relief in the wax tone itself.
 */
const MOTIF_PATHS: string[] = [
  // Flower petals (unequal, radiating from the knot at ~52,44)
  "M52 44 Q64 26 71 15 Q60 28 55 41", // NNE, longest
  "M50 42 Q38 30 33 20 Q44 28 53 39", // WNW, long and narrow
  "M56 42 Q74 34 88 35 Q72 44 58 46", // E
  "M57 47 Q74 52 86 61 Q70 60 58 52", // SE, smaller
  "M51 48 Q38 56 27 55 Q40 48 50 45", // W
  "M54 49 Q46 62 36 70 Q48 62 55 53", // SSW, merging toward the stem
  // Large leaf, centre-right below the flower
  "M64 66 C84 60 103 72 104 87 C105 101 90 110 74 106 C61 103 55 84 64 66 Z",
  // Leaf veins: central NW→SE vein + two faint branches
  "M67 70 Q83 82 98 90",
  "M79 79 Q87 76 95 81",
  "M85 87 Q93 85 100 90",
  // Faint stem from flower base to the leaf's tip
  "M56 52 Q60 60 64 66",
];

/** The long diagonal groove leading from the motif to the lower-left. */
const MOTIF_GROOVE = "M-4 44 L62 98";

/**
 * Irregular wax-blob outline: a smooth closed curve through twelve points
 * whose radii vary deterministically, so the seal reads as poured wax
 * without a displacement filter (which would seam along the fracture).
 */
const WAX_BLOB: string = (() => {
  const radii = [45, 49, 42, 47, 50, 43, 46, 41, 48, 44, 50, 42, 47, 45];
  const jitter = [0, 6, -4, 8, -6, 4, -2, 7, -5, 3, -7, 5, -3, 6];
  const pts = radii.map((r, i) => {
    const a = ((-90 + i * (360 / radii.length) + jitter[i]) * Math.PI) / 180;
    return [60 + r * Math.cos(a), 60 + r * Math.sin(a)] as const;
  });
  const mid = (a: readonly [number, number], b: readonly [number, number]) =>
    `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
  let d = `M ${mid(pts[pts.length - 1], pts[0])}`;
  for (let i = 0; i < pts.length; i++) {
    d += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mid(pts[i], pts[(i + 1) % pts.length])}`;
  }
  return `${d} Z`;
})();
