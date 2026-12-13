"use client";

import { useEffect, useState } from "react";
import {
  formatRgb,
  hexToRgb,
  normalizeHex,
  parseRgb,
  rgbToHex,
  type Rgb,
} from "@/lib/color";

const CHANNELS: { key: keyof Rgb; label: string }[] = [
  { key: "r", label: "R" },
  { key: "g", label: "G" },
  { key: "b", label: "B" },
];

type Props = {
  label: string;
  /** Canonical "#rrggbb" — the single source of truth for every control. */
  value: string;
  onChange: (hex: string) => void;
  hexLabel: string;
  rgbLabel: string;
};

/**
 * Colour control: swatch + hex field + RGB field + one slider per channel.
 *
 * All four controls are derived from `value`, never from their own initial
 * state, so opening the editor always shows the colour the template actually
 * has — the sliders sit on the current RGB values instead of snapping back to
 * 0 (or to a default) the moment the field re-renders.
 */
export default function ColorField({
  label,
  value,
  onChange,
  hexLabel,
  rgbLabel,
}: Props) {
  const hex = normalizeHex(value) ?? "#000000";
  const rgb: Rgb = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 };
  const [hexText, setHexText] = useState(hex);
  const [rgbText, setRgbText] = useState(formatRgb(rgb));

  // Re-sync the text fields when the colour changes from anywhere else
  // (swatch, sliders, template reload) without clobbering what the user is
  // typing when it already means the same colour.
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

  const applyChannel = (channel: keyof Rgb, raw: string) => {
    const next: Rgb = { ...rgb, [channel]: Number(raw) };
    onChange(rgbToHex(next.r, next.g, next.b));
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-wide text-slate-500">
            {hex}
          </span>
          <input
            type="color"
            aria-label={label}
            value={hex}
            onChange={(event) => onChange(event.target.value)}
            className="h-8 w-10 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5"
          />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-400">
            {hexLabel}
          </span>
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
            className="w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-700 focus:border-indigo-400 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-400">
            {rgbLabel}
          </span>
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
            className="w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-700 focus:border-indigo-400 focus:outline-none"
          />
        </label>
      </div>

      <div className="mt-3 space-y-1">
        {CHANNELS.map(({ key, label: channelLabel }) => (
          <div key={key} className="flex items-center gap-2">
            <span className="w-3 text-[11px] font-medium text-slate-400">
              {channelLabel}
            </span>
            <input
              type="range"
              min={0}
              max={255}
              step={1}
              value={rgb[key]}
              aria-label={`${label} ${channelLabel}`}
              onChange={(event) => applyChannel(key, event.target.value)}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-slate-200 accent-indigo-600"
            />
            <span className="w-7 text-right font-mono text-[11px] text-slate-500">
              {rgb[key]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
