/**
 * Phone-prefix helpers for the guest forms.
 *
 * The guest `phone` field is stored as a single human-readable string that may
 * include the international dial code (e.g. "+34 600 000 000"). The UI shows
 * it as two fields: a country-code prefix (prefilled from the browser's
 * locale) and the national number. This module combines/splits them and maps a
 * browser region tag to a dial code, purely so the client forms can offer a
 * sensibly-prefilled prefix without a network call.
 */

/** ISO 3166-1 alpha-2 country code → international dialing code (with +).
 *  Full territory list; NANP entries keep the shared "+1" root. */
export const COUNTRY_TO_DIAL: Record<string, string> = {
  AD: "+376", AE: "+971", AF: "+93", AG: "+1", AI: "+1", AL: "+355",
  AM: "+374", AO: "+244", AR: "+54", AS: "+1", AT: "+43", AU: "+61",
  AW: "+297", AX: "+358", AZ: "+994", BA: "+387", BB: "+1", BD: "+880",
  BE: "+32", BF: "+226", BG: "+359", BH: "+973", BI: "+257", BJ: "+229",
  BL: "+590", BM: "+1", BN: "+673", BO: "+591", BQ: "+599", BR: "+55",
  BS: "+1", BT: "+975", BV: "+47", BW: "+267", BY: "+375", BZ: "+501",
  CA: "+1", CC: "+61", CD: "+243", CF: "+236", CG: "+242", CH: "+41",
  CI: "+225", CK: "+682", CL: "+56", CM: "+237", CN: "+86", CO: "+57",
  CR: "+506", CU: "+53", CV: "+238", CW: "+599", CX: "+61", CY: "+357",
  CZ: "+420", DE: "+49", DJ: "+253", DK: "+45", DM: "+1", DO: "+1",
  DZ: "+213", EC: "+593", EE: "+372", EG: "+20", EH: "+212", ER: "+291",
  ES: "+34", ET: "+251", FI: "+358", FJ: "+679", FK: "+500", FM: "+691",
  FO: "+298", FR: "+33", GA: "+241", GB: "+44", GD: "+1", GE: "+995",
  GF: "+594", GG: "+44", GH: "+233", GI: "+350", GL: "+299", GM: "+220",
  GN: "+224", GP: "+590", GQ: "+240", GR: "+30", GS: "+500", GT: "+502",
  GU: "+1", GW: "+245", GY: "+592", HK: "+852", HN: "+504", HR: "+385",
  HT: "+509", HU: "+36", ID: "+62", IE: "+353", IL: "+972", IM: "+44",
  IN: "+91", IO: "+246", IQ: "+964", IR: "+98", IS: "+354", IT: "+39",
  JE: "+44", JM: "+1", JO: "+962", JP: "+81", KE: "+254", KG: "+996",
  KH: "+855", KI: "+686", KM: "+269", KN: "+1", KP: "+850", KR: "+82",
  KW: "+965", KY: "+1", KZ: "+7", LA: "+856", LB: "+961", LC: "+1",
  LI: "+423", LK: "+94", LR: "+231", LS: "+266", LT: "+370", LU: "+352",
  LV: "+371", LY: "+218", MA: "+212", MC: "+377", MD: "+373", ME: "+382",
  MF: "+590", MG: "+261", MH: "+692", MK: "+389", ML: "+223", MM: "+95",
  MN: "+976", MO: "+853", MP: "+1", MQ: "+596", MR: "+222", MS: "+1",
  MT: "+356", MU: "+230", MV: "+960", MW: "+265", MX: "+52", MY: "+60",
  MZ: "+258", NA: "+264", NC: "+687", NE: "+227", NF: "+672", NG: "+234",
  NI: "+505", NL: "+31", NO: "+47", NP: "+977", NR: "+674", NU: "+683",
  NZ: "+64", OM: "+968", PA: "+507", PE: "+51", PF: "+689", PG: "+675",
  PH: "+63", PK: "+92", PL: "+48", PM: "+508", PN: "+64", PR: "+1",
  PS: "+970", PT: "+351", PW: "+680", PY: "+595", QA: "+974", RE: "+262",
  RO: "+40", RS: "+381", RU: "+7", RW: "+250", SA: "+966", SB: "+677",
  SC: "+248", SD: "+249", SE: "+46", SG: "+65", SH: "+290", SI: "+386",
  SJ: "+477", SK: "+421", SL: "+232", SM: "+378", SN: "+221", SO: "+252",
  SR: "+597", SS: "+211", ST: "+239", SV: "+503", SX: "+1", SY: "+963",
  SZ: "+268", TC: "+1", TD: "+235", TF: "+262", TG: "+228", TH: "+66",
  TJ: "+992", TK: "+690", TL: "+670", TM: "+993", TN: "+216", TO: "+676",
  TR: "+90", TT: "+1", TV: "+688", TW: "+886", TZ: "+255", UA: "+380",
  UG: "+256", UM: "+268", US: "+1", UY: "+598", UZ: "+998", VA: "+379",
  VC: "+1", VE: "+58", VG: "+1", VI: "+1", VN: "+84", VU: "+678",
  WF: "+681", WS: "+685", XK: "+383", YE: "+967", YT: "+262", ZA: "+27",
  ZM: "+260", ZW: "+263",
};

/** Default dial code used when the browser region can't be matched. */
export const DEFAULT_DIAL_CODE = "+34";

/**
 * Map a locale/region tag (e.g. "es-ES", "en-US", "fr") to a dial code, or the
 * default when it can't be matched.
 */
export function dialCodeForRegion(region: string | undefined | null): string {
  if (!region) return DEFAULT_DIAL_CODE;
  const upper = region.trim().toUpperCase();
  // Strip any subtags: "es-ES" → "ES" (take the last, most specific, segment).
  const parts = upper.split(/[-_]/).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const c = COUNTRY_TO_DIAL[parts[i]];
    if (c) return c;
  }
  return DEFAULT_DIAL_CODE;
}

/** Dial code for the browser's primary language, or the default if unknown. */
export function browserDialCode(): string {
  if (typeof navigator === "undefined") return DEFAULT_DIAL_CODE;
  return dialCodeForRegion(navigator.language);
}

/** ISO 3166-1 alpha-2 → regional-indicator flag emoji ("ES" → "🇪🇸"). */
export function flagEmoji(iso: string): string {
  const letters = String(iso ?? "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  if (letters.length !== 2) return "";
  return String.fromCodePoint(
    ...[...letters].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)
  );
}

/** First ISO code known to use a dial code ("+1" → "US"), or null. */
export function isoForDial(dial: string): string | null {
  const target = String(dial ?? "").trim();
  const entry = Object.entries(COUNTRY_TO_DIAL).find(([, d]) => d === target);
  return entry ? entry[0] : null;
}

export type CountryOption = {
  iso: string;
  dial: string;
  flag: string;
  name: string;
};

/**
 * Country list for the prefix dropdown, with flag emoji and a localised name
 * (Intl.DisplayNames). Spain sorts first — the app's primary market — then
 * everything alphabetically in the given locale.
 */
export function countryOptions(locale: string = "es"): CountryOption[] {
  let displayNames: Intl.DisplayNames | null = null;
  try {
    displayNames = new Intl.DisplayNames([locale], { type: "region" });
  } catch {
    displayNames = null;
  }

  const options: CountryOption[] = Object.entries(COUNTRY_TO_DIAL).map(
    ([iso, dial]) => ({
      iso,
      dial,
      flag: flagEmoji(iso),
      name: displayNames?.of(iso) ?? iso,
    })
  );

  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  options.sort((a, b) => {
    if (a.iso === "ES") return -1;
    if (b.iso === "ES") return 1;
    return collator.compare(a.name, b.name);
  });
  return options;
}

/** Lowercase + strip diacritics so "espana" matches "España". */
function normalizeForSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Filter country options by a free-text query matching the country name
 * (diacritic-insensitive), the ISO code, or the dial code ("+34", "34" and
 * "esp" all work). Empty query returns every option, in the given order.
 */
export function filterCountryOptions(
  options: CountryOption[],
  query: string
): CountryOption[] {
  const q = normalizeForSearch(query.trim());
  if (!q) return options;
  const dialDigits = q.replace(/^\+/, "");
  return options.filter((option) => {
    if (normalizeForSearch(option.name).includes(q)) return true;
    if (option.iso.toLowerCase() === q) return true;
    const dial = option.dial.replace(/^\+/, "");
    return dialDigits.length > 0 && dial.startsWith(dialDigits);
  });
}

/**
 * Split a stored phone ("+34 600 000 000" / "+346****0000" / "600 000 000")
 * into { prefix: "+34"|"", number: "600 000 000" }. When there's no leading
 * `+`, prefix is "" and the whole thing is the number (the prefix field can
 * still choose one on save).
 */
export function splitPhone(phone: string | null | undefined): {
  prefix: string;
  number: string;
} {
  const raw = (phone ?? "").trim();
  if (!raw) return { prefix: "", number: "" };

  const hasPlus = raw.startsWith("+");
  const body = hasPlus ? raw.slice(1).trim() : raw;
  if (!hasPlus) return { prefix: "", number: raw };

  // Dial codes are 1-3 digits from the COUNTRY map — match the longest known
  // prefix that the number starts with, so "+34 600..." → "+34" + "600...".
  const digits = body.match(/^\d+/)?.[0] ?? "";
  let matched = "";
  for (let len = 3; len >= 1; len--) {
    const candidate = digits.slice(0, len);
    if (candidate && String(candidate).length === len) {
      const known = Object.values(COUNTRY_TO_DIAL).some(
        (d) => d === `+${candidate}`
      );
      if (known) {
        matched = candidate;
        break;
      }
    }
  }
  const prefix = matched ? `+${matched}` : "";
  const number = (matched ? body.slice(matched.length) : body).trim();
  return { prefix, number };
}

/**
 * Join a prefix and a national number into the stored phone form: strips the
 * leading "+" from the number if the user typed it again, collapses whitespace,
 * and puts a single space after the prefix. Empty → "".
 */
export function joinPhone(prefix: string, number: string): string {
  const p = (prefix ?? "").trim().replace(/\+/g, "");
  const n = (number ?? "").trim().replace(/^0+/, "0"); // keep a lone leading 0
  const digits = n.replace(/[^\d]/g, "");
  if (!digits) return ""; // a prefix with no number is not a stored phone
  return p ? `+${p} ${digits}` : digits;
}

/**
 * Ensure a phone has an international country code before it's handed to an
 * external service (Twilio / wa.me). If the stored value already starts with
 * "+" (e.g. "+34 600 000 000") it is returned E.164-normalised as-is.
 * Legacy records saved before the prefix field (e.g. "698754321") get the
 * default dial code prepended so providers never reject them. Fail-safe: never
 * mutates storage — this is a use-site normalisation only.
 */
export function ensureInternational(
  phone: string | null | undefined,
  defaultDial: string = DEFAULT_DIAL_CODE
): string {
  const raw = String(phone ?? "").trim();
  if (!raw) return "";
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (raw.startsWith("+")) return "+" + digits;
  // Legacy formats: "00..." (IDD escape) → "+". Bare national → prepend default.
  if (digits.startsWith("00")) return "+" + digits.slice(2);
  const def = defaultDial.replace(/\D/g, "");
  return def ? `+${def}${digits}` : digits;
}