import { describe, expect, it } from "vitest";
import {
  dialCodeForRegion,
  filterCountryOptions,
  splitPhone,
  joinPhone,
  ensureInternational,
  flagEmoji,
  isoForDial,
  countryOptions,
  DEFAULT_DIAL_CODE,
} from "@/lib/phone-prefix";

describe("dialCodeForRegion", () => {
  it("maps a region tag to its dial code", () => {
    expect(dialCodeForRegion("es")).toBe("+34");
    expect(dialCodeForRegion("ES")).toBe("+34");
    expect(dialCodeForRegion("es-ES")).toBe("+34");
    expect(dialCodeForRegion("en-US")).toBe("+1");
    expect(dialCodeForRegion("fr-FR")).toBe("+33");
    expect(dialCodeForRegion("mx")).toBe("+52");
  });

  it("falls back to the default for unknown regions", () => {
    expect(dialCodeForRegion("xx-XX")).toBe(DEFAULT_DIAL_CODE);
    expect(dialCodeForRegion(null)).toBe(DEFAULT_DIAL_CODE);
    expect(dialCodeForRegion("")).toBe(DEFAULT_DIAL_CODE);
  });
});

describe("splitPhone", () => {
  it("splits a prefixed stored phone into prefix + number", () => {
    expect(splitPhone("+34 600 000 000")).toEqual({
      prefix: "+34",
      number: "600 000 000",
    });
    expect(splitPhone("+34600000000")).toEqual({
      prefix: "+34",
      number: "600000000",
    });
    expect(splitPhone("+1 202 555 0199")).toEqual({
      prefix: "+1",
      number: "202 555 0199",
    });
  });

  it("returns the whole thing as number when there is no +", () => {
    expect(splitPhone("600 000 000")).toEqual({
      prefix: "",
      number: "600 000 000",
    });
  });

  it("handles empty input", () => {
    expect(splitPhone("")).toEqual({ prefix: "", number: "" });
    expect(splitPhone(null)).toEqual({ prefix: "", number: "" });
  });
});

describe("joinPhone", () => {
  it("joins prefix and number into stored form", () => {
    expect(joinPhone("+34", "600 000 000")).toBe("+34 600000000");
    expect(joinPhone("34", "600000000")).toBe("+34 600000000");
    expect(joinPhone("+1", "202 555 0199")).toBe("+1 2025550199");
  });

  it("is empty when both parts are empty", () => {
    expect(joinPhone("", "")).toBe("");
    expect(joinPhone("+34", "")).toBe("");
    expect(joinPhone("", "600")).toBe("600");
  });
});

describe("flagEmoji", () => {
  it("builds the regional-indicator pair for a country", () => {
    expect(flagEmoji("ES")).toBe("\u{1F1EA}\u{1F1F8}");
    expect(flagEmoji("gb")).toBe("\u{1F1EC}\u{1F1E7}");
    expect(flagEmoji("PT")).toBe("\u{1F1F5}\u{1F1F9}");
  });

  it("returns empty for junk", () => {
    expect(flagEmoji("")).toBe("");
    expect(flagEmoji("E")).toBe("");
    expect(flagEmoji("ESP")).toBe("");
    expect(flagEmoji("12")).toBe("");
  });
});

describe("isoForDial", () => {
  it("finds the country for a dial code", () => {
    expect(isoForDial("+34")).toBe("ES");
    expect(isoForDial("+33")).toBe("FR");
    expect(isoForDial("+352")).toBe("LU");
  });

  it("returns null for unknown dial codes", () => {
    expect(isoForDial("+999")).toBeNull();
    expect(isoForDial("")).toBeNull();
  });
});

describe("countryOptions", () => {
  it("puts Spain first and includes every known country", () => {
    const options = countryOptions("es");
    expect(options[0]).toMatchObject({ iso: "ES", dial: "+34" });
    expect(options.length).toBeGreaterThan(50);
    const isos = options.map((o) => o.iso);
    expect(new Set(isos).size).toBe(isos.length);
  });

  it("carries a flag and a localised name for each country", () => {
    const spain = countryOptions("es").find((o) => o.iso === "ES");
    expect(spain?.flag).toBe("\u{1F1EA}\u{1F1F8}");
    expect(spain?.name).toBe("España");

    const uk = countryOptions("en").find((o) => o.iso === "GB");
    expect(uk?.name).toBe("United Kingdom");
  });

  it("keeps the dial code in sync with the map", () => {
    const fr = countryOptions("fr").find((o) => o.iso === "FR");
    expect(fr?.dial).toBe("+33");
  });

  it("covers the full territory list (not just the old shortlist)", () => {
    const options = countryOptions("es");
    expect(options.length).toBeGreaterThan(200);
    // Regression: Chile was previously mapped to Denmark's +45.
    expect(options.find((o) => o.iso === "CL")?.dial).toBe("+56");
    expect(options.find((o) => o.iso === "DK")?.dial).toBe("+45");
    expect(options.find((o) => o.iso === "JP")?.dial).toBe("+81");
    expect(options.find((o) => o.iso === "AU")?.dial).toBe("+61");
  });
});

describe("filterCountryOptions", () => {
  const options = countryOptions("es");

  it("returns everything for an empty query", () => {
    expect(filterCountryOptions(options, "")).toHaveLength(options.length);
    expect(filterCountryOptions(options, "   ")).toHaveLength(options.length);
  });

  it("matches by country name, ignoring diacritics and case", () => {
    expect(filterCountryOptions(options, "espana").map((o) => o.iso)).toContain("ES");
    expect(filterCountryOptions(options, "ESPANA").map((o) => o.iso)).toContain("ES");
    expect(filterCountryOptions(options, "méx").map((o) => o.iso)).toContain("MX");
  });

  it("matches by dial code with or without +", () => {
    expect(filterCountryOptions(options, "+34").map((o) => o.iso)).toContain("ES");
    expect(filterCountryOptions(options, "34").map((o) => o.iso)).toContain("ES");
    expect(filterCountryOptions(options, "+56").map((o) => o.iso)).toEqual(["CL"]);
  });

  it("matches by ISO code", () => {
    expect(filterCountryOptions(options, "jp").map((o) => o.iso)).toEqual(["JP"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(filterCountryOptions(options, "zzzznope")).toEqual([]);
  });
});

describe("ensureInternational", () => {
  it("keeps an already-international number", () => {
    expect(ensureInternational("+34 600 000 000")).toBe("+34600000000");
    expect(ensureInternational("+34600000000")).toBe("+34600000000");
  });

  it("prepends the default dial code to a legacy bare national number", () => {
    expect(ensureInternational("698754321")).toBe("+34698754321");
    expect(ensureInternational("600 000 000")).toBe("+34600000000");
  });

  it("supports a custom default dial code", () => {
    expect(ensureInternational("600123456", "+44")).toBe("+44600123456");
  });

  it("treats a 00 IDD escape as a leading +", () => {
    expect(ensureInternational("0044 12345")).toBe("+4412345");
  });

  it("returns empty for empty input", () => {
    expect(ensureInternational("")).toBe("");
    expect(ensureInternational(null)).toBe("");
  });
});