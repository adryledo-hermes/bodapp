"use client";

import { useEffect, useMemo, useState } from "react";
import {
  browserDialCode,
  countryOptions,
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
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
};

/**
 * Phone input split in two: a country dropdown (flag + dial code) and the
 * national number.
 *
 * The dropdown defaults to the dial code already stored on the guest, falling
 * back to the browser's region on a blank form. The number field keeps the
 * spacing the user types while the parent always receives the canonical
 * "+34 600000000" form, so storage and the OTP allowlist never see a raw
 * half-typed string.
 */
export default function PhoneField({
  id,
  label,
  value,
  onChange,
  locale,
  prefixLabel,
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

  useEffect(() => {
    if (!prefix) return;
    const next = isoForDial(prefix);
    if (next) setIso(next);
  }, [prefix]);

  useEffect(() => {
    setTyped((prev) => (prev.replace(/\D/g, "") === number ? prev : number));
  }, [number]);

  const dial = options.find((option) => option.iso === iso)?.dial ?? "";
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
        <label className="sr-only" htmlFor={prefixId}>
          {prefixLabel}
        </label>
        <select
          id={prefixId}
          value={iso}
          onChange={(event) => applyCountry(event.target.value)}
          aria-label={prefixLabel}
          disabled={disabled}
          className="w-32 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-700 focus:border-indigo-400 focus:outline-none disabled:bg-slate-100"
        >
          {options.map((option) => (
            <option key={option.iso} value={option.iso}>
              {option.flag} {option.dial}
            </option>
          ))}
        </select>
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
