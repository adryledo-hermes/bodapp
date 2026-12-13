"use client";

import { useEffect, useId, useState } from "react";
import {
  formatRgb,
  hexToRgb,
  normalizeHex,
  parseRgb,
  rgbToHex,
} from "@/lib/color";

type Props = {
  label: string;
  /** Canonical "#rrggbb" — the single source of truth for the swatch and the fields. */
  value: string;
  onChange: (hex: string) => void;
  hexLabel: string;
  rgbLabel: string;
};

/**
 * Compact colour control: the swatch stays in the main panel exactly like
 * before, and the hex/RGB text fields live in a disclosure underneath, closed
 * by default. Sliders are deliberately absent — the system picker already has
 * them, and duplicating them made the panel noisy.
 */
export default function ColorField({
  label,
  value,
  onChange,
  hexLabel,
  rgbLabel,
}: Props) {
  const hex = normalizeHex(value) ?? "#000000";
  const rgb = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 };

  const [open, setOpen] = useState(false);
  const [hexText, setHexText] = useState(hex);
  const [rgbText, setRgbText] = useState(formatRgb(rgb));
  const panelId = useId();

  // Re-sync the text fields when the colour changes from the swatch, without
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

  const fieldCls =
    "w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-700 focus:border-indigo-400 focus:outline-none";
  const fieldLabelCls =
    "mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-400";

  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="text-sm text-slate-600">{label}</span>
        <input
          type="color"
          aria-label={label}
          value={hex}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 w-12 cursor-pointer rounded border border-slate-300"
        />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
          className="text-xs font-medium text-slate-400 underline-offset-2 transition-colors hover:text-indigo-600 hover:underline"
        >
          {hexLabel} · {rgbLabel} {open ? "▾" : "▸"}
        </button>
      </div>

      {open && (
        <div id={panelId} className="mt-2 grid grid-cols-2 gap-2">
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
      )}
    </div>
  );
}
