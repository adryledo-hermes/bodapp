/**
 * Two abstraction layers over the OTP delivery services, so the provider can
 * be swapped without touching the OTP flow:
 *
 *   Layer 1 — WhatsAppProvider
 *   Layer 2 — SmsProvider
 *
 * (Layer numbering is just how the registries are organised; which channel
 * is tried first is OTP_CHANNEL_ORDER in config — see ./otp-channels.ts.)
 *
 * Contract for BOTH layers:
 *   - `send(to, body, templateVars?)` takes a BARE E.164 number and the
 *     already-rendered message body, plus optional approved-template
 *     variables (WhatsApp — see the layer-1 interface); it returns
 *     { ok, error? } and never throws.
 *   - Each provider owns its own addressing (the Twilio WhatsApp provider
 *     adds the `whatsapp:` prefix itself; an email/other provider would not).
 *   - Credentials live in the provider, never in the flow.
 *
 * Provider selection is by env var, one per layer:
 *   OTP_WHATSAPP_PROVIDER  default "twilio"
 *   OTP_SMS_PROVIDER       default "twilio"
 *
 * An unknown name resolves to `null` (not a throw), so a misconfigured
 * provider degrades to `sent:false` in the flow instead of crashing a request.
 * Adding a provider = one entry in the registry below.
 */

import { twilioSmsProvider, twilioWhatsAppProvider } from "./twilio-provider";

/** Result every provider returns. */
export interface ProviderResult {
  ok: boolean;
  error?: string;
  /**
   * Machine-readable failure code (`http_error`, `credentials_missing`, …) so
   * the channel layer can write a greppable log line without parsing prose.
   */
  code?: string;
}

/** Layer 1 — WhatsApp delivery. */
export interface WhatsAppProvider {
  readonly name: string;
  /**
   * `templateVars` carries substitution values for an APPROVED content
   * template (Twilio sends them as ContentVariables; placeholder {{1}} = the
   * OTP code). WhatsApp only accepts free-form text inside the 24-hour
   * customer-service window — outside it, and on trial-level accounts, Twilio
   * rejects a plain Body with 400/21654 "ContentSid Required". The flow
   * therefore ALWAYS passes the code; a provider configured for plain text
   * simply ignores the argument.
   */
  send(
    to: string,
    body: string,
    templateVars?: Record<string, string>
  ): Promise<ProviderResult>;
}

/** Layer 2 — SMS delivery. */
export interface SmsProvider {
  readonly name: string;
  send(to: string, body: string): Promise<ProviderResult>;
}

/** Built-in registries — add a new provider here and it becomes selectable. */
export const WHATSAPP_PROVIDERS: Record<string, WhatsAppProvider> = {
  twilio: twilioWhatsAppProvider,
};

export const SMS_PROVIDERS: Record<string, SmsProvider> = {
  twilio: twilioSmsProvider,
};

/** Used when the corresponding `OTP_*_PROVIDER` env var is unset/empty. */
export const DEFAULT_PROVIDER = "twilio";

function pick<T>(registry: Record<string, T>, envName: string): T | null {
  const wanted = (process.env[envName] || DEFAULT_PROVIDER)
    .trim()
    .toLowerCase();
  return registry[wanted] ?? null;
}

/** Resolve the configured WhatsApp provider (null when unknown). */
export function getWhatsAppProvider(): WhatsAppProvider | null {
  return pick(WHATSAPP_PROVIDERS, "OTP_WHATSAPP_PROVIDER");
}

/** Resolve the configured SMS provider (null when unknown). */
export function getSmsProvider(): SmsProvider | null {
  return pick(SMS_PROVIDERS, "OTP_SMS_PROVIDER");
}

/** Names available for tests/docs/diagnostics. */
export function listWhatsAppProviders(): string[] {
  return Object.keys(WHATSAPP_PROVIDERS);
}

export function listSmsProviders(): string[] {
  return Object.keys(SMS_PROVIDERS);
}
