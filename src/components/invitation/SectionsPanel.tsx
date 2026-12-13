"use client";

import { SECTION_KEYS, type SectionKey } from "@/lib/invitation";
import SectionToggle from "@/components/invitation/SectionToggle";

/**
 * Top-to-bottom order of the invitation, so the grid reads like the preview it
 * controls (the accommodation question sits inside the RSVP card, at the end).
 * Every SECTION_KEYS member must appear exactly once — asserted by
 * tests/lib/template-editor-sections.test.ts.
 */
export const PREVIEW_ORDER: readonly SectionKey[] = [
  "message",
  "countdown",
  "details",
  "dressCode",
  "schedule",
  "directions",
  "accommodation",
  "bank",
  "rsvp",
  "accommodationQuestion",
];

type SectionsPanelProps = {
  /** Heading shown above the grid. */
  title: string;
  /** Currently visible sections (whitelist, see isSectionVisible). */
  sections: SectionKey[];
  /** Localized name of one section, used as the row label + switch a11y name. */
  labelFor: (key: SectionKey) => string;
  onToggle: (key: SectionKey) => void;
};

/**
 * Every invitation-section switch, in ONE place, inside the preview panel.
 *
 * They used to be scattered: seven next to the editor's field labels, three
 * inline in the preview. Two problems with that — you had to hunt for the
 * switch that owns a section, and a switch living inside a hidden section
 * disappeared exactly when you needed it (to switch it back on). This panel
 * renders all of SECTION_KEYS, always visible, in preview order.
 */
export default function SectionsPanel({
  title,
  sections,
  labelFor,
  onToggle,
}: SectionsPanelProps) {
  return (
    <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
          {title}
        </h3>
        <span className="text-[11px] text-slate-500">
          {sections.length}/{SECTION_KEYS.length}
        </span>
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        {PREVIEW_ORDER.map((key) => (
          <li key={key} className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-700">{labelFor(key)}</span>
            <SectionToggle
              label={labelFor(key)}
              enabled={sections.includes(key)}
              onChange={() => onToggle(key)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
