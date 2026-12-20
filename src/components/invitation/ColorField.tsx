"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  WEDDING_COLOR_SUGGESTIONS,
  formatRgb,
  hexToRgb,
  hsvToHex,
  normalizeHex,
  parseRgb,
  rgbToHex,
  rgbToHsv,
  withHsvChannel,
  type Hsv,
} from "@/lib/color";

type Props = {
  label: string;
  /** Canonical "#rrggbb" — the single source of truth for the swatch and the fields. */
  value: string;
  onChange: (hex: string) => void;
  hexLabel: string;
  rgbLabel: string;
  suggestionsLabel: string;
  customLabel: string;
  hueLabel: string;
  saturationLabel: string;
  valueLabel: string;
  /** The couple's saved custom colours, offered above the suggestions. */
  savedColors?: string[];
  onSaveColor?: (hex: string) => void;
  onRemoveSavedColor?: (hex: string) => void;
  savedColorsLabel?: string;
  saveColorLabel?: string;
  colorSavedLabel?: string;
  removeSavedColorLabel?: string;
};

/**
 * Colour control with its own panel, instead of the native colour input: the browser picker's hue/saturation/value sliders do not
 * reliably open on a colour that was set programmatically (they come up at
 * the left / black), so the panel below owns the state. Every control here —
 * suggestion swatches, HSV sliders, hex and RGB fields — starts from the
 * stored hex, never from a value seeded once into state, so the sliders
 * always sit on the chosen colour (including after a template switch, a
 * suggestion click, or a hex edit) instead of starting at zero.
 *
 * One deliberate exception while SLIDING: the slider working state below.
 * Re-deriving all three channels from the hex after every slider move is
 * lossy (byte rounding drifts untouched channels; grey/black lose the hue),
 * so a drag keeps the other two channels exactly as set and only changes
 * the one being moved. The override is dropped as soon as the colour
 * changes from anywhere else (suggestion, hex/RGB field, template switch).
 *
 * The panel is closed by default; the swatch in the main row shows the
 * current colour exactly like before.
 */
export default function ColorField({
  label,
  value,
  onChange,
  hexLabel,
  rgbLabel,
  suggestionsLabel,
  customLabel,
  hueLabel,
  saturationLabel,
  valueLabel,
  savedColors = [],
  onSaveColor,
  onRemoveSavedColor,
  savedColorsLabel,
  saveColorLabel,
  colorSavedLabel,
  removeSavedColorLabel,
}: Props) {
  const hex = normalizeHex(value) ?? "#000000";
  const rgb = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 };
  const derivedHsv = rgbToHsv(rgb);

  // Slider working state: while the user drags, untouched channels stay
  // exactly as set instead of being re-derived from the rounded hex.
  // `ownHexRef` remembers the hex our own slider moves produced, so an
  // external colour change (suggestion / hex / RGB / template switch) is
  // recognised and drops the override back to the derived values.
  const [hsvOverride, setHsvOverride] = useState<Hsv | null>(null);
  const ownHexRef = useRef<string | null>(null);
  useEffect(() => {
    if (hsvOverride !== null && hex !== ownHexRef.current) {
      setHsvOverride(null);
    }
  }, [hex, hsvOverride]);
  const hsv = hsvOverride ?? derivedHsv;
  const isSaved = savedColors.includes(hex);

  const [open, setOpen] = useState(false);
  const [hexText, setHexText] = useState(hex);
  const [rgbText, setRgbText] = useState(formatRgb(rgb));
  const panelId = useId();

  // Re-sync the text fields when the colour changes elsewhere, without
  // clobbering what the user is typing when it already means the same colour.
  useEffect(() => {
    setHexText((prev) => (normalizeHex(prev) === hex ? prev : hex));
  }, [hex]);

  useEffect(() => {
    setRgbText((prev) => {
      const parsed = parseRgb(prev);
      return parsed && rgbToHex(parsed.r, parsed.g, parsed.b) === hex
        ? prev
        : formatRgb(rgb);
    });
  }, [hex, rgb.r, rgb.g, rgb.b]);

  const applyHex = (raw: string) => {
    setHexText(raw);
    if (/^#?[0-9a-f]{6}$/i.test(raw.trim())) {
      const next = normalizeHex(raw);
      if (next) onChange(next);
    }
  };

  const commitHex = () => {
    const next = normalizeHex(hexText);
    if (next) onChange(next);
    else setHexText(hex);
  };

  const applyRgb = (raw: string) => {
    setRgbText(raw);
    const next = parseRgb(raw);
    if (next) onChange(rgbToHex(next.r, next.g, next.b));
  };

  const commitRgb = () => {
    const next = parseRgb(rgbText);
    if (next) onChange(rgbToHex(next.r, next.g, next.b));
    else setRgbText(formatRgb(rgb));
  };

  const setHsv = (partial: Partial<Hsv>) => {
    // Only the moved channel changes; the other two carry over exactly.
    const next = withHsvChannel(hsv, partial);
    const nextHex = hsvToHex(next.h, next.s, next.v);
    ownHexRef.current = nextHex;
    setHsvOverride(next);
    onChange(nextHex);
  };

  const fieldCls =
    "w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-700 focus:border-indigo-400 focus:outline-none";
  const fieldLabelCls =
    "mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-400";
  const sectionLabelCls =
    "mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-400";
  const sliderCls =
    "h-4 w-full cursor-pointer appearance-none rounded-full border border-slate-300 disabled:opacity-50";

  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="text-sm text-slate-600">{label}</span>
        <button
          type="button"
          aria-label={label}
          aria-expanded={open}
          aria-controls={panelId}
          title={hex}
          onClick={() => setOpen((current) => !current)}
          className="h-9 w-12 cursor-pointer rounded border border-slate-300"
          style={{ backgroundColor: hex }}
        />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
          className="text-xs font-medium text-slate-400 underline-offset-2 transition-colors hover:text-indigo-600 hover:underline"
        >
          {customLabel} {open ? "▾" : "▸"}
        </button>
      </div>

      {open && (
        <div
          id={panelId}
          className="mt-2 w-72 max-w-[85vw] space-y-4 rounded-lg border border-slate-200 bg-white p-3"
        >
          {savedColors.length > 0 && savedColorsLabel && (
            <div>
              <span className={sectionLabelCls}>{savedColorsLabel}</span>
              <div className="flex flex-wrap gap-1.5">
                {savedColors.map((saved) => (
                  <span key={saved} className="relative inline-block">
                    <button
                      type="button"
                      title={saved}
                      aria-label={saved}
                      aria-pressed={saved === hex}
                      onClick={() => onChange(saved)}
                      className={`h-7 w-7 rounded-full border border-slate-300 transition ${
                        saved === hex
                          ? "ring-2 ring-indigo-500 ring-offset-1"
                          : "hover:scale-110"
                      }`}
                      style={{ backgroundColor: saved }}
                    />
                    {onRemoveSavedColor && removeSavedColorLabel && (
                      <button
                        type="button"
                        title={`${removeSavedColorLabel} ${saved}`}
                        aria-label={`${removeSavedColorLabel} ${saved}`}
                        onClick={() => onRemoveSavedColor(saved)}
                        className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 bg-white text-[10px] leading-none text-slate-500 transition hover:text-red-600"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div>
            <span className={sectionLabelCls}>{suggestionsLabel}</span>
            <div className="flex flex-wrap gap-1.5">
              {WEDDING_COLOR_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  title={suggestion}
                  aria-label={suggestion}
                  aria-pressed={suggestion === hex}
                  onClick={() => onChange(suggestion)}
                  className={`h-7 w-7 rounded-full border border-slate-300 transition ${
                    suggestion === hex
                      ? "ring-2 ring-indigo-500 ring-offset-1"
                      : "hover:scale-110"
                  }`}
                  style={{ backgroundColor: suggestion }}
                />
              ))}
            </div>
          </div>

          <div>
            <span className={sectionLabelCls}>{customLabel}</span>
            <div className="space-y-2">
              <label className="block">
                <span className={fieldLabelCls}>
                  {hueLabel} · {hsv.h}°
                </span>
                <input
                  type="range"
                  min={0}
                  max={359}
                  value={hsv.h}
                  aria-label={hueLabel}
                  onChange={(event) => setHsv({ h: Number(event.target.value) })}
                  className={sliderCls}
                  style={{
                    background: `linear-gradient(90deg, ${hsvToHex(0, 100, 100)}, ${hsvToHex(60, 100, 100)}, ${hsvToHex(120, 100, 100)}, ${hsvToHex(180, 100, 100)}, ${hsvToHex(240, 100, 100)}, ${hsvToHex(300, 100, 100)}, ${hsvToHex(359, 100, 100)})`,
                  }}
                />
              </label>
              <label className="block">
                <span className={fieldLabelCls}>
                  {saturationLabel} · {hsv.s}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={hsv.s}
                  aria-label={saturationLabel}
                  onChange={(event) => setHsv({ s: Number(event.target.value) })}
                  className={sliderCls}
                  style={{
                    background: `linear-gradient(90deg, ${hsvToHex(hsv.h, 0, hsv.v)}, ${hsvToHex(hsv.h, 100, hsv.v)})`,
                  }}
                />
              </label>
              <label className="block">
                <span className={fieldLabelCls}>
                  {valueLabel} · {hsv.v}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={hsv.v}
                  aria-label={valueLabel}
                  onChange={(event) => setHsv({ v: Number(event.target.value) })}
                  className={sliderCls}
                  style={{
                    background: `linear-gradient(90deg, ${hsvToHex(hsv.h, hsv.s, 0)}, ${hsvToHex(hsv.h, hsv.s, 100)})`,
                  }}
                />
              </label>
            </div>

            {onSaveColor && saveColorLabel && (
              <button
                type="button"
                disabled={isSaved}
                onClick={() => onSaveColor(hex)}
                className="mt-3 w-full rounded-md border border-indigo-300 px-2 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-50 disabled:cursor-default disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
              >
                {isSaved ? `✓ ${colorSavedLabel ?? ""}` : saveColorLabel}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className={fieldLabelCls}>{hexLabel}</span>
              <input
                value={hexText}
                onChange={(event) => applyHex(event.target.value)}
                onBlur={commitHex}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitHex();
                  }
                }}
                spellCheck={false}
                className={fieldCls}
              />
            </label>
            <label className="block">
              <span className={fieldLabelCls}>{rgbLabel}</span>
              <input
                value={rgbText}
                onChange={(event) => applyRgb(event.target.value)}
                onBlur={commitRgb}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitRgb();
                  }
                }}
                spellCheck={false}
                className={fieldCls}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
