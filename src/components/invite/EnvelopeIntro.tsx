"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { envelopePaletteFor, mixHex, withAlpha } from "@/lib/color";
import { translate, type Locale } from "@/lib/i18n";

/**
 * EnvelopeIntro — a tactile wedding envelope in cotton rag paper sealed
 * with a poured wax botanical stamp. Colours derive from the active
 * template (see `envelopePaletteFor` in lib/color.ts): the envelope wears
 * template primary, the wax seal and pocket print wear the accent, and
 * the emerging invitation sheet expands into the template's background so
 * the transition into the full invitation is seamless. The primary, accent,
 * background and text are worn verbatim — never nudged — so the envelope
 * matches the colours chosen in the template preview.
 *
 * Flat z-index stacking (no preserve-3d): back z1 · card z2 (→z10 once it
 * clears the pocket) · pocket z3 · flap z4→z1 (swapped as it passes
 * edge-on) · seal z5.
 *
 * ONE continuous motion (no discrete stages, no separate effects): a
 * single rAF-driven progress value (0→1 over ~4.2s) feeds every element
 * through overlapping smoothstep windows, so each movement starts before
 * the previous one ends and the velocity carries through:
 *     0.00–0.11  wax fractures into two bevelled pieces
 *     0.08–0.34  fragments drift away as the flap unfolds 180°
 *                (z-index swaps 4→1 as it passes edge-on)
 *     0.30–0.54  invitation card glides out of the pocket
 *     0.46–0.92  envelope recedes/fades as one while the card zooms to
 *                fill the whole viewport (camera push-in, starting while
 *                the card is still rising out of the pocket)
 *     0.80–1.00  real invitation cross-dissolves in place as the zoom
 *                lands — the sequence ends INSIDE the invitation page
 *  at 1.00      overlay unmounts and focus moves to the invitation
 *
 * Reduced motion collapses this to a short fade; no-JS (see the noscript
 * style at the bottom) skips the envelope entirely.
 */

interface EnvelopeIntroProps {
  primary: string;
  accent: string;
  /** Template invitation background so the expanding sheet matches the page. */
  background?: string;
  /** Template main-text colour for the card heading; derived when absent. */
  text?: string;
  coupleTitle: string;
  /** Optional short date line for the card (e.g. "12 · septiembre · 2026"). */
  cardDate?: string;
  /** The wedding date printed on the envelope pocket, under the initials. */
  envelopeDate?: string;
  locale: Locale;
  /** Rendered once the envelope sequence completes. */
  children: React.ReactNode;
}

/** Total opening duration: every motion is a window of this one timeline. */
const OPEN_DURATION_MS = 4200;
const REDUCED_OPEN_MS = 220;

/** Smoothstep over a window [a, b] of the global progress — the single
 *  easing every element shares, so motions overlap instead of queueing. */
function seg(t: number, a: number, b: number): number {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}
const lerp = (from: number, to: number, k: number) => from + (to - from) * k;
const num = (v: number) => Number(v.toFixed(3));

export default function EnvelopeIntro({
  primary,
  accent,
  background,
  text,
  coupleTitle,
  cardDate,
  envelopeDate,
  locale,
  children,
}: EnvelopeIntroProps) {
  const [progress, setProgress] = useState(0); // 0 sealed → 1 open (one timeline)
  const [isOpen, setIsOpen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const rafId = useRef<number | null>(null);
  const startedAt = useRef(0);
  const contentRef = useRef<HTMLDivElement>(null);
  const t = useCallback((key: string) => translate(locale, key), [locale]);
  const palette = envelopePaletteFor(primary, accent, background, text);
  const sheetBg = background || palette.card;

  // Fine 1:1 cotton rag paper tooth + subtle horizontal laid fibres,
  // shared by rear panel, pocket and flap so the envelope reads as one
  // continuous sheet of 300gsm stationery (no stretched dots/bubbles).
  const paperTextureOverlay = (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ mixBlendMode: "soft-light" }}
      aria-hidden
    >
      <rect width="100%" height="100%" filter="url(#paperTooth)" opacity="0.48" />
      <rect width="100%" height="100%" filter="url(#paperWeave)" opacity="0.16" />
    </svg>
  );

  useEffect(() => {
    return () => {
      if (rafId.current !== null) window.cancelAnimationFrame(rafId.current);
    };
  }, []);

  // Every animated value derives from the ONE progress timeline. Windows
  // overlap deliberately: the flap starts before the crack settles, the
  // card rises before the flap lands, the zoom begins before the rise
  // ends, and the invitation fades in while the zoom is still landing.
  const crack = seg(progress, 0, 0.11);
  const drift = seg(progress, 0.1, 0.26);
  const flapK = seg(progress, 0.08, 0.34);
  const flapAngle = 180 * flapK;
  const flapBehind = flapAngle > 90;
  const rise = seg(progress, 0.3, 0.54);
  const zoom = seg(progress, 0.46, 0.92);
  const recede = seg(progress, 0.48, 0.72);
  const reveal = seg(progress, 0.8, 1);
  const sealBroken = progress > 0;
  const envOpacity = 1 - recede;
  const envShift = `translateY(${num(34 * recede)}%) scale(${num(lerp(1, 0.94, recede))})`;

  // Move focus to the invitation once revealed so keyboard/AT users land on
  // the content, not on the (now unmounted) seal button.
  useEffect(() => {
    if (isOpen) contentRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  const handleTap = useCallback(() => {
    if (progress > 0) return; // rapid taps cannot restart the sequence

    // Reduced motion: keep the seal interaction, replace the choreography
    // with a short fade straight to the invitation.
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setReducedMotion(true);
      setProgress(1);
      window.setTimeout(() => setIsOpen(true), REDUCED_OPEN_MS);
      return;
    }

    // ONE continuous timeline driven by rAF — no stage timers, so the
    // motions below overlap and blend instead of running one by one.
    startedAt.current = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - startedAt.current) / OPEN_DURATION_MS);
      setProgress(p);
      if (p < 1) {
        rafId.current = window.requestAnimationFrame(tick);
      } else {
        rafId.current = null;
        setIsOpen(true);
      }
    };
    rafId.current = window.requestAnimationFrame(tick);
  }, [progress]);

  const flapOpenK = flapK; // 0 sealed → 1 fully unfolded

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
    // Crack separates the halves along the fracture; drift then carries
    // them away while the flap is still unfolding — no CSS transition,
    // the rAF timeline already eases every value.
    const x = lerp(6.5 * crack, 16, drift);
    const y = lerp(2.5 * crack, 16, drift);
    const rot = lerp(-5 * crack, -13, drift);
    return {
      transformBox: "fill-box",
      transformOrigin: side === "left" ? "85% 50%" : "15% 50%",
      filter: `drop-shadow(1.5px 2.5px 2.5px ${withAlpha(palette.edge, 0.34)})`,
      transform:
        progress === 0
          ? "none"
          : `translate(${num(dir * x)}px, ${num(y)}px) rotate(${num(dir * rot)}deg)`,
      opacity: 1 - drift,
    };
  };

  const stripes = `repeating-linear-gradient(45deg, ${withAlpha(palette.edge, 0.14)} 0px, ${withAlpha(palette.edge, 0.14)} 1px, transparent 1px, transparent 11px)`;

  const contentVisible = isOpen || progress > 0;
  const contentStyle: React.CSSProperties = isOpen
    ? {}
    : !contentVisible
      ? { display: "none" }
      : {
          // Fades in DURING the zoom's landing (reveal window 0.80–1.00),
          // so the camera push ends inside the real invitation.
          opacity: num(reveal),
          transform: reducedMotion
            ? "translateY(0)"
            : `translateY(${num(12 * (1 - reveal))}px)`,
        };

  return (
    <>
      {/* The invitation is always mounted; the envelope overlays it until
          opened. With JS disabled the noscript style below removes the
          overlay and shows the invitation directly. */}
      <div
        ref={contentRef}
        id="invitation-content"
        tabIndex={-1}
        className="outline-none"
        style={contentStyle}
      >
        {children}
      </div>

      {!isOpen && (
        <div
          id="envelope-intro"
          className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden px-5 select-none"
          style={{
            background: `radial-gradient(circle at 50% 24%, ${mixHex(palette.backdrop, "#ffffff", 0.72)} 0%, ${palette.backdrop} 60%, ${mixHex(palette.backdrop, palette.edge, 0.84)} 100%)`,
            // The backdrop itself dissolves only as the zoom lands, so the
            // card expansion reads as the camera moving INTO the page.
            opacity: reducedMotion ? (isOpen ? 0 : 1) : num(1 - reveal),
            pointerEvents: progress > 0 ? "none" : "auto",
          }}
        >
          {/* Procedural 3D cotton paper tooth + fine laid weave (shared by
              envelope pieces below, rendered at native 1:1 pixel scale). */}
          <svg width="0" height="0" className="absolute" aria-hidden>
            <defs>
              <filter
                id="paperTooth"
                x="0"
                y="0"
                width="100%"
                height="100%"
                colorInterpolationFilters="sRGB"
              >
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.65"
                  numOctaves="5"
                  seed="3"
                  stitchTiles="stitch"
                  result="noise"
                />
                <feDiffuseLighting
                  in="noise"
                  lightingColor="#ffffff"
                  surfaceScale="1.25"
                >
                  <feDistantLight azimuth="45" elevation="58" />
                </feDiffuseLighting>
              </filter>
              <filter
                id="paperWeave"
                x="0"
                y="0"
                width="100%"
                height="100%"
                colorInterpolationFilters="sRGB"
              >
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.035 0.45"
                  numOctaves="3"
                  seed="17"
                  stitchTiles="stitch"
                  result="fibers"
                />
                <feColorMatrix in="fibers" type="saturate" values="0" />
              </filter>
            </defs>
          </svg>

          {/* Welcome heading + hint */}
          <h1
            className="inv-serif mb-1 text-center text-4xl font-normal italic tracking-wide sm:text-5xl"
            style={{
              color: palette.ink,
              opacity: num(1 - seg(progress, 0.01, 0.14)),
            }}
          >
            {t("inv.envelopeWelcome")}
          </h1>
          <p
            id="envelope-hint"
            className="mb-10 text-center text-xs uppercase tracking-[0.22em]"
            style={{
              color: withAlpha(palette.ink, 0.65),
              opacity: num(1 - seg(progress, 0.01, 0.14)),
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
              className="absolute inset-0 z-[1] overflow-hidden rounded-[6px]"
              style={{
                background: `${stripes}, linear-gradient(160deg, ${palette.liner} 0%, ${palette.back} 100%)`,
                border: `1px solid ${withAlpha(palette.edge, 0.18)}`,
                boxShadow: `inset 0 12px 28px ${withAlpha(palette.edge, 0.24)}, 0 1px 0 rgba(255,255,255,0.55)`,
                transform: envShift,
                opacity: envOpacity,
              }}
            >
              {paperTextureOverlay}
            </div>

            {/* z-2 (→z-10 once clear of the pocket): invitation card — glides
                out of the pocket, then expands smoothly to fill the viewport */}
            <div
              className="absolute left-1/2 overflow-hidden"
              style={{
                // Zoom window: size/top/position interpolate CONTINUOUSLY
                // with rise (one calc per property, no discrete switch), so
                // the glide out of the pocket flows straight into the
                // full-viewport push-in.
                zIndex: progress >= 0.48 ? 10 : 2,
                top: `${num(lerp(35, 42, zoom))}%`,
                width: `calc(${num(60 * (1 - zoom))}% + ${num(120 * zoom)}vw)`,
                height: `calc(${num(60 * (1 - zoom))}% + ${num(130 * zoom)}dvh)`,
                borderRadius: `${num(3 * (1 - zoom))}px`,
                background:
                  zoom < 0.5
                    ? `linear-gradient(175deg, ${mixHex(sheetBg, "#ffffff", 0.55)} 0%, ${sheetBg} 65%, ${mixHex(sheetBg, palette.paperDeep, 0.88)} 100%)`
                    : sheetBg,
                boxShadow: `0 1px 2px ${withAlpha(palette.edge, 0.14 * (1 - zoom))}, 0 14px 36px ${withAlpha(palette.edge, 0.28 * (1 - zoom))}`,
                transform: `translate(-50%, ${num(lerp(-82 * rise, -50, zoom))}%)`,
              }}
            >
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                style={{
                  mixBlendMode: "soft-light",
                  opacity: num(lerp(0.35, 0.15, zoom)),
                }}
                aria-hidden
              >
                <rect width="100%" height="100%" filter="url(#paperTooth)" />
              </svg>
              <div
                className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-center"
                style={{
                  // Camera push-in: the printed card swells toward the
                  // viewer and dissolves as the real invitation takes over.
                  opacity: num(1 - seg(progress, 0.48, 0.7)),
                  transform: `scale(${num(lerp(1, 1.45, zoom))})`,
                }}
              >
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
              className="absolute inset-0 z-[3] rounded-[6px]"
              style={{
                background: `linear-gradient(168deg, ${mixHex(palette.paper, "#ffffff", 0.92)} 0%, ${palette.paper} 48%, ${palette.paperDeep} 100%)`,
                clipPath: "polygon(0 0, 50% 55%, 100% 0, 100% 100%, 0 100%)",
                filter: `drop-shadow(0 18px 30px ${withAlpha(palette.edge, 0.28)})`,
                transform: envShift,
                opacity: envOpacity,
              }}
            >
                {/* side wing fold shading */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `linear-gradient(112deg, ${withAlpha(palette.edge, 0.14)} 0%, transparent 28%)`,
                    clipPath: "polygon(0 0, 50% 55%, 0 100%)",
                  }}
                />
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `linear-gradient(248deg, ${withAlpha(palette.edge, 0.14)} 0%, transparent 28%)`,
                    clipPath: "polygon(100% 0, 50% 55%, 100% 100%)",
                  }}
                />
                {/* subtle bottom-fold lip shading */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `linear-gradient(0deg, ${withAlpha(palette.edge, 0.12)} 0%, transparent 24%)`,
                  }}
                />
                {/* crisp bevelled V-fold seams: shadow crease + lit paper edge */}
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  viewBox="0 0 300 200"
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  <path
                    d="M 0 0 L 150 110 L 300 0"
                    fill="none"
                    stroke={withAlpha(palette.edge, 0.36)}
                    strokeWidth="1.3"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d="M 0 1.4 L 150 111.4 L 300 1.4"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {paperTextureOverlay}
                {/* soft cast shadow of the closed flap onto the pocket */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-[62%]"
                  style={{
                    background: `radial-gradient(ellipse 68% 48% at 50% 82%, ${withAlpha(palette.edge, 0.22)} 0%, transparent 72%)`,
                    opacity: num(1 - flapOpenK),
                  }}
                />
                {/* soft peripheral vignette */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `radial-gradient(ellipse at 50% 42%, transparent 56%, ${withAlpha(palette.edge, 0.12)} 100%)`,
                  }}
                />
                {/* The couple's initials + wedding date, printed on the
                    envelope front in the chosen accent. */}
                {(coupleInitials || envelopeDate) && (
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-[10%] flex flex-col items-center gap-1.5 text-center"
                    style={{
                      color: accent,
                      textShadow: `0 1px 0 ${withAlpha(palette.edge, 0.22)}`,
                    }}
                  >
                    {coupleInitials && (
                      <p
                        className="inv-serif italic leading-none tracking-[0.06em]"
                        style={{ fontSize: "clamp(18px, 5vw, 26px)" }}
                      >
                        {coupleInitials}
                      </p>
                    )}
                    {envelopeDate && (
                      <p className="text-[9px] uppercase tracking-[0.32em] opacity-90">
                        {envelopeDate}
                      </p>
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
                  // True continuous angle from the timeline; as the zoom
                  // recedes the whole envelope (envShift) carries it away.
                  transform: `translateY(${num(34 * recede)}%) rotateX(${num(flapAngle)}deg) scale(${num(lerp(1, 0.94, recede))})`,
                  opacity: envOpacity,
                  filter: `drop-shadow(0 8px 14px ${withAlpha(palette.edge, 0.26)})`,
                }}
              >
                {/* front face */}
                <div
                  className="absolute inset-0"
                  style={{
                    clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                    background: `linear-gradient(176deg, ${mixHex(palette.flap, "#ffffff", 0.84)} 0%, ${palette.flap} 52%, ${mixHex(palette.paper, palette.paperDeep, 0.65)} 100%)`,
                    backfaceVisibility: "hidden",
                  }}
                >
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `radial-gradient(ellipse at 50% 100%, ${withAlpha(palette.edge, 0.1)}, transparent 48%)`,
                    }}
                  />
                  {paperTextureOverlay}
                  {/* subtle paper-edge bevel along the flap's V edges */}
                  <svg
                    className="pointer-events-none absolute inset-0 h-full w-full"
                    viewBox="0 0 300 110"
                    preserveAspectRatio="none"
                    aria-hidden
                  >
                    <path
                      d="M 1 0.5 L 150 109 L 299 0.5"
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="1.2"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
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

              {/* z-5: poured wax seal — two fragments split along a jagged fracture */}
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
                  className="relative block cursor-pointer touch-manipulation rounded-full transition-transform duration-300 ease-out hover:scale-[1.03] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-default disabled:hover:scale-100"
                  style={{ width: 78, height: 78 }}
                >
                  <svg viewBox="0 0 120 120" width="100%" height="100%">
                    <defs>
                      {/* Outer poured wax collar: warm top-left sheen rolling
                          off to deep shadowed edge at lower-right. */}
                      <radialGradient id="waxPoolGrad" cx="34%" cy="28%" r="74%">
                        <stop offset="0%" stopColor={mixHex(palette.waxLight, "#ffffff", 0.72)} />
                        <stop offset="28%" stopColor={palette.waxLight} />
                        <stop offset="62%" stopColor={palette.wax} />
                        <stop offset="88%" stopColor={palette.waxDark} />
                        <stop offset="100%" stopColor={mixHex(palette.waxDark, "#000000", 0.65)} />
                      </radialGradient>
                      {/* Recessed brass-die stamp well: inverted lighting
                          (dark upper-left cast shadow, warm lower-right bounce)
                          so the centre reads as genuinely pressed inward. */}
                      <linearGradient id="waxWellGrad" x1="16%" y1="12%" x2="84%" y2="88%">
                        <stop offset="0%" stopColor={mixHex(palette.waxDark, palette.wax, 0.52)} />
                        <stop offset="44%" stopColor={palette.wax} />
                        <stop offset="84%" stopColor={mixHex(palette.wax, palette.waxLight, 0.62)} />
                        <stop offset="100%" stopColor={palette.waxLight} />
                      </linearGradient>
                      {/* Satin beeswax micro-texture via directional 3D bump lighting. */}
                      <filter
                        id="waxSurface"
                        x="0"
                        y="0"
                        width="100%"
                        height="100%"
                        colorInterpolationFilters="sRGB"
                      >
                        <feTurbulence
                          type="fractalNoise"
                          baseFrequency="0.14"
                          numOctaves="3"
                          seed="11"
                          result="waxNoise"
                        />
                        <feDiffuseLighting
                          in="waxNoise"
                          lightingColor="#ffffff"
                          surfaceScale="0.9"
                        >
                          <feDistantLight azimuth="315" elevation="52" />
                        </feDiffuseLighting>
                      </filter>
                      <filter id="waxSoftBlur" x="-20%" y="-20%" width="140%" height="140%">
                        <feGaussianBlur stdDeviation="1.4" />
                      </filter>
                      {/* Fracture halves: each side of the jagged crack line */}
                      <clipPath id="waxClip-left">
                        <polygon points="0,0 65,0 55,26 66,52 53,80 63,120 0,120" />
                      </clipPath>
                      <clipPath id="waxClip-right">
                        <polygon points="65,0 120,0 120,120 63,120 53,80 66,52 55,26" />
                      </clipPath>
                      <clipPath id="waxClip-blob">
                        <path d={WAX_BLOB} />
                      </clipPath>
                    </defs>
                    {(["left", "right"] as const).map((side) => (
                      <g
                        key={side}
                        clipPath={
                          sealBroken || side === "right"
                            ? `url(#waxClip-${side})`
                            : undefined
                        }
                        style={fragmentStyle(side)}
                      >
                        {/* 1. Poured molten outer collar */}
                        <path d={WAX_BLOB} fill="url(#waxPoolGrad)" />

                        {/* 2. Pillowy raised outer lip highlight & outer rim shadow */}
                        <g clipPath="url(#waxClip-blob)">
                          {/* Satin highlight curving along upper-left molten bead */}
                          <path
                            d="M 22 49 A 41 41 0 0 1 71 19"
                            fill="none"
                            stroke={mixHex(palette.waxLight, "#ffffff", 0.55)}
                            strokeWidth="4.2"
                            strokeLinecap="round"
                            opacity="0.38"
                            filter="url(#waxSoftBlur)"
                          />
                          {/* Soft lower-right underside roll-off */}
                          <path
                            d="M 99 66 A 42 42 0 0 1 48 101"
                            fill="none"
                            stroke={mixHex(palette.waxDark, "#000000", 0.6)}
                            strokeWidth="5"
                            strokeLinecap="round"
                            opacity="0.34"
                            filter="url(#waxSoftBlur)"
                          />
                          {/* Raised collar ridge directly outside the brass-die impression */}
                          <circle
                            cx="60"
                            cy="60"
                            r="36"
                            fill="none"
                            stroke={palette.waxDark}
                            strokeWidth="4.2"
                            opacity="0.26"
                            filter="url(#waxSoftBlur)"
                          />
                          <path
                            d="M 30 42 A 35.5 35.5 0 0 1 78 29"
                            fill="none"
                            stroke={palette.waxLight}
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            opacity="0.48"
                            filter="url(#waxSoftBlur)"
                          />
                        </g>

                        {/* 3. Recessed circular stamp well */}
                        <circle cx="60" cy="60" r="33" fill="url(#waxWellGrad)" />
                        {/* Crisp lip-wall edge where the brass die pressed down */}
                        <circle
                          cx="60"
                          cy="60"
                          r="33"
                          fill="none"
                          stroke={palette.waxDark}
                          strokeWidth="1.4"
                          opacity="0.52"
                        />
                        {/* Fine engraved inner bezel ring in relief */}
                        <circle
                          cx="60.6"
                          cy="60.7"
                          r="29"
                          fill="none"
                          stroke={palette.waxDark}
                          strokeWidth="0.9"
                          opacity="0.48"
                        />
                        <circle
                          cx="59.5"
                          cy="59.4"
                          r="29"
                          fill="none"
                          stroke={palette.waxLight}
                          strokeWidth="0.85"
                          opacity="0.5"
                        />

                        {/* 4. Delicate botanical olive/laurel sprig stamped in
                            3D relief inside the recessed well (no ink, wax
                            tones only: cast shadow down-right, highlight ridge
                            up-left, raised wax body). */}
                        <g aria-hidden>
                          {/* Cast shadow layer */}
                          <g transform="translate(0.9 1.1)" opacity="0.62">
                            <path
                              d={MOTIF_STEM}
                              fill="none"
                              stroke={palette.waxDark}
                              strokeWidth="1.6"
                              strokeLinecap="round"
                            />
                            {MOTIF_LEAVES.map((d, i) => (
                              <path key={i} d={d} fill={palette.waxDark} />
                            ))}
                          </g>
                          {/* Highlight catchlight ridge */}
                          <g transform="translate(-0.7 -0.8)" opacity="0.68">
                            <path
                              d={MOTIF_STEM}
                              fill="none"
                              stroke={palette.waxLight}
                              strokeWidth="1.4"
                              strokeLinecap="round"
                            />
                            {MOTIF_LEAVES.map((d, i) => (
                              <path key={i} d={d} fill={palette.waxLight} />
                            ))}
                          </g>
                          {/* Raised wax-tone body */}
                          <g>
                            <path
                              d={MOTIF_STEM}
                              fill="none"
                              stroke={mixHex(palette.wax, palette.waxLight, 0.72)}
                              strokeWidth="1.35"
                              strokeLinecap="round"
                            />
                            {MOTIF_LEAVES.map((d, i) => (
                              <path
                                key={i}
                                d={d}
                                fill={mixHex(palette.wax, palette.waxLight, 0.72)}
                              />
                            ))}
                          </g>
                        </g>

                        {/* 5. Satin beeswax micro-texture over the whole blob */}
                        <g clipPath="url(#waxClip-blob)" style={{ mixBlendMode: "soft-light" }}>
                          <rect
                            width="120"
                            height="120"
                            filter="url(#waxSurface)"
                            opacity="0.34"
                          />
                        </g>

                        {/* 6. Bevelled fracture face along the split (hidden while sealed) */}
                        <path
                          d="M 65 0 L 55 26 L 66 52 L 53 80 L 63 120"
                          fill="none"
                          stroke={side === "left" ? palette.waxDark : palette.waxLight}
                          strokeWidth={side === "left" ? 3.2 : 2.6}
                          opacity={sealBroken ? (side === "left" ? 0.38 : 0.32) : 0}
                        />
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
              background: withAlpha(palette.edge, 0.26),
              opacity: envOpacity,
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
 * Delicate engraved botanical sprig (olive/laurel branch) strictly centered
 * inside the recessed wax well (r ≤ 24 around 60,60) so it never collides
 * with the raised outer rim. Rendered in three offset layers (shadow,
 * highlight, raised wax body) so it reads as fine brass-die relief.
 */
const MOTIF_STEM = "M 54 82 C 56 71 60 59 62 41";

const MOTIF_LEAVES: string[] = [
  // Crown bud at the apex
  "M 62 41 C 59.5 36.5 60.5 32.5 63 31 C 65 33.5 64.5 37.5 62 41 Z",
  // Upper-left & upper-right pair
  "M 61 46 C 55.5 44 52 40.5 51 37 C 55 37.5 59 41 61 46 Z",
  "M 61.5 48 C 66.5 45.5 70.5 43 72.5 39.5 C 68.5 39.5 64 43 61.5 48 Z",
  // Mid-left & mid-right pair
  "M 59.5 56 C 52.5 54 48 50.5 46 46.5 C 51 46.5 56.5 50.5 59.5 56 Z",
  "M 60 58 C 66.5 56 72 53 75 49 C 70 49 64 52.5 60 58 Z",
  // Lower-left & lower-right pair
  "M 57 67 C 49.5 66 44.5 63 42 58.5 C 47.5 58 53.5 61.5 57 67 Z",
  "M 58 69 C 65 67.5 71 64.5 74 60.5 C 69 60.5 62.5 63.5 58 69 Z",
  // Base accent leaf
  "M 55.5 76 C 50 76 46.5 74 44.5 70.5 C 49 70 53 72.5 55.5 76 Z",
];

/**
 * Organic poured-wax pool outline: 20 evenly spaced angles modulated by
 * low-frequency harmonics so the perimeter has natural molten surface
 * tension (1–2 gentle lobes, never spiky or lumpy) and stays deterministic
 * across SSR and client without a displacement filter.
 */
const WAX_BLOB: string = (() => {
  const n = 20;
  const pts = Array.from({ length: n }, (_, i) => {
    const theta = (i * 2 * Math.PI) / n;
    const r =
      49.2 +
      2.3 * Math.cos(2 * theta - 0.55) +
      1.6 * Math.sin(3 * theta + 0.85) +
      0.85 * Math.cos(5 * theta - 0.35);
    return [60 + r * Math.cos(theta), 60 + r * Math.sin(theta)] as const;
  });
  const mid = (a: readonly [number, number], b: readonly [number, number]) =>
    `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
  let d = `M ${mid(pts[pts.length - 1], pts[0])}`;
  for (let i = 0; i < pts.length; i++) {
    d += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mid(pts[i], pts[(i + 1) % pts.length])}`;
  }
  return `${d} Z`;
})();
