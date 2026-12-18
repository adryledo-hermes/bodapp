import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildOtpBody,
  configuredChannelOrder,
  envFlag,
  otpChannels,
  parseOtpChannelOrder,
  primaryChannel,
  sendOtp,
  smsEnabled,
  whatsappEnabled,
} from "../../src/lib/otp-channels";
import {
  getSmsProvider,
  getWhatsAppProvider,
} from "../../src/lib/otp-providers";
import {
  whatsappAddress,
  whatsappRecipient,
} from "../../src/lib/twilio-provider";

const ENV_KEYS = [
  "OTP_CHANNEL_ORDER",
  "OTP_WHATSAPP_ENABLED",
  "OTP_SMS_ENABLED",
  "OTP_WHATSAPP_PROVIDER",
  "OTP_SMS_PROVIDER",
  "DEFAULT_DIAL_CODE",
] as const;

let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = {};
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    const v = saved[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

/** Fake provider that records recipients/args and replays scripted outcomes. */
function fakeProvider(name: string, outcomes: boolean[]) {
  const calls: Array<{
    to: string;
    body: string;
    templateVars?: Record<string, string>;
  }> = [];
  let i = 0;
  return {
    name,
    calls,
    async send(
      to: string,
      body: string,
      templateVars?: Record<string, string>
    ): Promise<{ ok: boolean; error?: string }> {
      calls.push({ to, body, templateVars });
      const ok = outcomes[i++] ?? false;
      return ok ? { ok: true } : { ok: false, error: `${name} refused` };
    },
  };
}

const PHONE = "+34612345678";

describe("envFlag", () => {
  it("uses the fallback when unset or empty", () => {
    delete process.env.OTP_WHATSAPP_ENABLED;
    expect(envFlag("OTP_WHATSAPP_ENABLED", true)).toBe(true);
    process.env.OTP_WHATSAPP_ENABLED = "   ";
    expect(envFlag("OTP_WHATSAPP_ENABLED", false)).toBe(false);
  });

  it("parses the usual truthy/falsey spellings", () => {
    for (const v of ["1", "true", "TRUE", "yes", "on"]) {
      process.env.OTP_SMS_ENABLED = v;
      expect(envFlag("OTP_SMS_ENABLED", false), v).toBe(true);
    }
    for (const v of ["0", "false", "FALSE", "no", "off"]) {
      process.env.OTP_WHATSAPP_ENABLED = v;
      expect(envFlag("OTP_WHATSAPP_ENABLED", true), v).toBe(false);
    }
  });

  it("falls back on unrecognised values", () => {
    process.env.OTP_SMS_ENABLED = "banana";
    expect(envFlag("OTP_SMS_ENABLED", false)).toBe(false);
    process.env.OTP_WHATSAPP_ENABLED = "banana";
    expect(envFlag("OTP_WHATSAPP_ENABLED", true)).toBe(true);
  });
});

describe("channel configuration", () => {
  it("defaults to SMS only (WhatsApp disabled)", () => {
    expect(smsEnabled()).toBe(true);
    expect(whatsappEnabled()).toBe(false);
    expect(otpChannels()).toEqual(["sms"]);
    expect(primaryChannel()).toBe("sms");
  });

  it("enables the WhatsApp channel via OTP_WHATSAPP_ENABLED", () => {
    process.env.OTP_WHATSAPP_ENABLED = "true";
    expect(otpChannels()).toEqual(["sms", "whatsapp"]);
  });

  it("supports WhatsApp-only when SMS is turned off", () => {
    process.env.OTP_SMS_ENABLED = "false";
    process.env.OTP_WHATSAPP_ENABLED = "true";
    expect(otpChannels()).toEqual(["whatsapp"]);
    expect(primaryChannel()).toBe("whatsapp");
  });

  it("reports no channel when everything is disabled", () => {
    process.env.OTP_WHATSAPP_ENABLED = "false";
    process.env.OTP_SMS_ENABLED = "false";
    expect(otpChannels()).toEqual([]);
    expect(primaryChannel()).toBeNull();
  });
});

describe("OTP_CHANNEL_ORDER priority list", () => {
  it("parses the config list: trims, lowercases, dedupes, drops unknowns", () => {
    expect(parseOtpChannelOrder(" WhatsApp, SMS, whatsapp, pigeon ,")).toEqual([
      "whatsapp",
      "sms",
    ]);
    expect(parseOtpChannelOrder(undefined)).toEqual([]);
    expect(parseOtpChannelOrder("")).toEqual([]);
    expect(parseOtpChannelOrder("pigeon")).toEqual([]);
  });

  it("drives the order from config, not from code", () => {
    process.env.OTP_SMS_ENABLED = "true";
    process.env.OTP_WHATSAPP_ENABLED = "true";
    process.env.OTP_CHANNEL_ORDER = "whatsapp,sms";
    expect(configuredChannelOrder()).toEqual(["whatsapp", "sms"]);
    expect(otpChannels()).toEqual(["whatsapp", "sms"]);
    expect(primaryChannel()).toBe("whatsapp");
  });

  it("keeps only enabled channels from the configured list", () => {
    process.env.OTP_CHANNEL_ORDER = "whatsapp,sms";
    // WhatsApp flag defaults off, so it is skipped despite being listed first.
    expect(otpChannels()).toEqual(["sms"]);
  });

  it("treats a configured list as the set: unlisted enabled channels are not tried", () => {
    process.env.OTP_SMS_ENABLED = "true";
    process.env.OTP_WHATSAPP_ENABLED = "true";
    process.env.OTP_CHANNEL_ORDER = "sms";
    expect(otpChannels()).toEqual(["sms"]);
  });

  it("falls back to the documented order when the list is unset or invalid", () => {
    process.env.OTP_SMS_ENABLED = "true";
    process.env.OTP_WHATSAPP_ENABLED = "true";
    expect(configuredChannelOrder()).toEqual(["sms", "whatsapp"]);
    process.env.OTP_CHANNEL_ORDER = "pigeon";
    expect(configuredChannelOrder()).toEqual(["sms", "whatsapp"]);
    expect(otpChannels()).toEqual(["sms", "whatsapp"]);
  });

  it("dispatches in the configured order", async () => {
    process.env.OTP_SMS_ENABLED = "true";
    process.env.OTP_WHATSAPP_ENABLED = "true";
    process.env.OTP_CHANNEL_ORDER = "whatsapp,sms";
    const wa = fakeProvider("whatsapp", [false]);
    const sms = fakeProvider("sms", [true]);
    const res = await sendOtp(PHONE, "123456", { whatsapp: wa, sms });
    expect(res).toMatchObject({ ok: true, channel: "sms" });
    expect(res.attempted).toEqual(["whatsapp", "sms"]);
  });
});

describe("sendOtp — channel dispatch", () => {
  it("delivers over SMS by default and never touches WhatsApp", async () => {
    const wa = fakeProvider("whatsapp", [true]);
    const sms = fakeProvider("sms", [true]);
    const res = await sendOtp(PHONE, "123456", {
      whatsapp: wa,
      sms: sms,
    });
    expect(res).toMatchObject({ ok: true, channel: "sms" });
    expect(res.attempted).toEqual(["sms"]);
    expect(sms.calls).toHaveLength(1);
    expect(sms.calls[0].to).toBe(PHONE);
    expect(sms.calls[0].body).toBe(buildOtpBody("123456"));
    expect(wa.calls).toHaveLength(0);
  });

  it("falls back to WhatsApp only when the fallback is enabled", async () => {
    process.env.OTP_WHATSAPP_ENABLED = "true";
    const wa = fakeProvider("whatsapp", [true]);
    const sms = fakeProvider("sms", [false]);
    const res = await sendOtp(PHONE, "123456", {
      whatsapp: wa,
      sms: sms,
    });
    expect(res).toMatchObject({ ok: true, channel: "whatsapp" });
    expect(res.attempted).toEqual(["sms", "whatsapp"]);
    expect(sms.calls).toHaveLength(1);
    expect(wa.calls).toHaveLength(1);
    expect(wa.calls[0].to).toBe(PHONE);
  });

  it("does NOT call WhatsApp when SMS delivered", async () => {
    process.env.OTP_WHATSAPP_ENABLED = "true";
    const wa = fakeProvider("whatsapp", [true]);
    const sms = fakeProvider("sms", [true]);
    const res = await sendOtp(PHONE, "123456", {
      whatsapp: wa,
      sms: sms,
    });
    expect(res.channel).toBe("sms");
    expect(wa.calls).toHaveLength(0);
  });

  it("fails without calling WhatsApp when the fallback is disabled", async () => {
    const wa = fakeProvider("whatsapp", [true]);
    const sms = fakeProvider("sms", [false]);
    const res = await sendOtp(PHONE, "123456", {
      whatsapp: wa,
      sms: sms,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("sms refused");
    expect(res.attempted).toEqual(["sms"]);
    expect(wa.calls).toHaveLength(0);
  });

  it("never touches the network when every channel is disabled", async () => {
    process.env.OTP_SMS_ENABLED = "false";
    process.env.OTP_WHATSAPP_ENABLED = "false";
    const sms = fakeProvider("sms", [true]);
    const res = await sendOtp(PHONE, "123456", {
      sms: sms,
    });
    expect(res).toMatchObject({
      ok: false,
      error: "no otp channel enabled",
      attempted: [],
    });
    expect(sms.calls).toHaveLength(0);
  });

  it("reports an unconfigured provider instead of throwing", async () => {
    const res = await sendOtp(PHONE, "123456", { sms: null });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("sms provider not configured");
    expect(res.attempted).toEqual(["sms"]);
  });

  it("rejects an unusable phone before calling any provider", async () => {
    const sms = fakeProvider("sms", [true]);
    const res = await sendOtp("???", "123456", {
      sms: sms,
    });
    expect(res.ok).toBe(false);
    expect(sms.calls).toHaveLength(0);
  });

  it("resolves the provider from env when not injected", async () => {
    process.env.OTP_SMS_PROVIDER = "nope";
    const res = await sendOtp(PHONE, "123456");
    expect(res.ok).toBe(false);
    expect(res.error).toBe("sms provider not configured");
  });
});

describe("provider registry (the two abstraction layers)", () => {
  it("defaults both layers to the Twilio providers", () => {
    expect(getWhatsAppProvider()?.name).toBe("twilio");
    expect(getSmsProvider()?.name).toBe("twilio");
  });

  it("returns null for an unknown provider name", () => {
    process.env.OTP_WHATSAPP_PROVIDER = "does-not-exist";
    process.env.OTP_SMS_PROVIDER = "does-not-exist";
    expect(getWhatsAppProvider()).toBeNull();
    expect(getSmsProvider()).toBeNull();
  });
});

describe("Twilio addressing helpers", () => {
  it("normalises a WhatsApp sender to the whatsapp: address form", () => {
    expect(whatsappAddress("+14155238886")).toBe("whatsapp:+14155238886");
    expect(whatsappAddress("14155238886")).toBe("whatsapp:+14155238886");
    expect(whatsappAddress("whatsapp:+14155238886")).toBe(
      "whatsapp:+14155238886"
    );
  });

  it("prefixes the WhatsApp recipient, leaving SMS bare", () => {
    expect(whatsappRecipient("+34612345678")).toBe("whatsapp:+34612345678");
  });
});
