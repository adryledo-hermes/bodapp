"use client";

import { useEffect, useMemo, useState } from "react";
import {
  browserDialCode,
  countryOptions,
  filterCountryOptions,
  isoForDial,
  joinPhone,
  splitPhone,
} from "@/lib/phone-prefix";

type PhoneFieldProps = {
  id?: string;
  /** Visible label ("Phone"). */
  label: string;
  /** Value in stored form: "+34 600 000 000" (or a bare legacy number). */
  value: string;
  onChange: (value: string) => void;
  /** Locale for the country names in the dropdown. */
  locale: string;
  /** Accessible label for the prefix dropdown ("Prefix"). */
  prefixLabel: string;
  /** Search-box label/placeholder inside the country dropdown. */
  searchLabel?: string;
  /** Message shown when the country search matches nothing. */
  noResultsLabel?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
};

/**
 * Phone input split in two: a country dropdown (flag + dial code) and the
 * national number.
 *
 * The dropdown defaults to the dial code already stored on the guest, falling
 * back to the browser's region on a blank form. The closed control shows only
 * the flag + prefix; opening it reveals a searchable list where each row
 * shows the country name together with its prefix, filterable by name or
 * dial code. The number field keeps the spacing the user types while the
 * parent always receives the canonical "+34 600000000" form, so storage and
 * the OTP allowlist never see a raw half-typed string.
 */
export default function PhoneField({
  id,
  label,
  value,
  onChange,
  locale,
  prefixLabel,
  searchLabel,
  noResultsLabel,
  placeholder,
  required = false,
  disabled = false,
}: PhoneFieldProps) {
  const { prefix, number } = splitPhone(value);
  const options = useMemo(() => countryOptions(locale), [locale]);

  const [iso, setIso] = useState(
    () => isoForDial(prefix) ?? isoForDial(browserDialCode()) ?? "ES"
  );
  // Keep the spacing the user typed; only re-sync when the stored number
  // actually changed to something else (load, reset, another editor).
  const [typed, setTyped] = useState(number);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!prefix) return;
    const next = isoForDial(prefix);
    if (next) setIso(next);
  }, [prefix]);

  useEffect(() => {
    setTyped((prev) => (prev.replace(/\D/g, "") === number ? prev : number));
  }, [number]);

  const selected = options.find((option) => option.iso === iso);
  const dial = selected?.dial ?? "";
  const filtered = useMemo(
    () => filterCountryOptions(options, query),
    [options, query]
  );
  const digits = typed.replace(/\D/g, "");
  const numberId = id ?? "phone-number";
  const prefixId = `${numberId}-prefix`;

  function applyNumber(raw: string) {
    setTyped(raw);
    const nextDigits = raw.replace(/\D/g, "");
    onChange(nextDigits ? joinPhone(dial, nextDigits) : "");
  }

  function applyCountry(nextIso: string) {
    setIso(nextIso);
    const nextDial = options.find((option) => option.iso === nextIso)?.dial ?? "";
    onChange(digits ? joinPhone(nextDial, digits) : "");
  }

  function pick(nextIso: string) {
    applyCountry(nextIso);
    setOpen(false);
    setQuery("");
  }

  return (
    <div>
      <label
        htmlFor={numberId}
        className="mb-1 block text-sm font-medium text-slate-700"
      >
        {label}
        {required ? " *" : ""}
      </label>
      <div className="flex items-center gap-2">
        <div
          className="relative shrink-0"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setOpen(false);
              setQuery("");
            }
          }}
        >
          <button
            type="button"
            id={prefixId}
            aria-label={prefixLabel}
            aria-haspopup="listbox"
            aria-expanded={open}
            disabled={disabled}
            onClick={() => {
              setOpen((v) => !v);
              setQuery("");
            }}
            className="flex w-28 items-center justify-between gap-1 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-700 focus:border-indigo-400 focus:outline-none disabled:bg-slate-100"
          >
            <span>
              {selected?.flag} {dial}
            </span>
            <span aria-hidden className="text-slate-400">
              ▾
            </span>
          </button>

          {open && !disabled && (
            <div className="absolute top-full left-0 z-30 mt-1 w-64 max-w-[85vw] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
              <div className="border-b border-slate-100 p-2">
                <input
                  type="search"
                  value={query}
                  autoFocus
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setOpen(false);
                      setQuery("");
                    } else if (event.key === "Enter" && filtered[0]) {
                      event.preventDefault();
                      pick(filtered[0].iso);
                    }
                  }}
                  placeholder={searchLabel ?? prefixLabel}
                  aria-label={searchLabel ?? prefixLabel}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <ul
                role="listbox"
                aria-label={prefixLabel}
                className="max-h-56 overflow-y-auto py-1"
              >
                {filtered.length === 0 ? (
                  <li className="px-3 py-2 text-sm text-slate-400">
                    {noResultsLabel ?? "—"}
                  </li>
                ) : (
                  filtered.map((option) => (
                    <li key={option.iso}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={option.iso === iso}
                        onClick={() => pick(option.iso)}
                        className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-indigo-50 ${
                          option.iso === iso
                            ? "bg-indigo-50 font-medium text-indigo-900"
                            : "text-slate-700"
                        }`}
                      >
                        <span aria-hidden>{option.flag}</span>
                        <span className="min-w-0 flex-1 truncate">
                          {option.name}
                        </span>
                        <span className="shrink-0 text-slate-500">
                          {option.dial}
                        </span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}
        </div>
        <input
          id={numberId}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          value={typed}
          onChange={(event) => applyNumber(event.target.value)}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          className="w-full flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none disabled:bg-slate-100"
        />
      </div>
    </div>
  );
}
