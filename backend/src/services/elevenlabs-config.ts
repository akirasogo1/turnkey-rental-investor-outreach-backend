import { env } from "../config/env.js";

export const ELEVENLABS_API_BASE_URL = "https://api.elevenlabs.io/v1";
export const ELEVENLABS_TOOL_AUTH_HEADER = "X-Backend-Shared-Secret";
export const ELEVENLABS_LEGACY_N8N_AUTH_HEADER = "X-N8N-Shared-Secret";
export const ELEVENLABS_DEFAULT_POST_CALL_WEBHOOK_NAME =
  "Turnkey Rental Demo Backend Post-Call";

export const ELEVENLABS_TOOL_ENDPOINT_PATHS = {
  "check-booking-slots": "/api/tools/check-booking-slots",
  "reserve-strategy-call": "/api/tools/reserve-strategy-call",
  "create-human-followup": "/api/tools/create-human-followup",
  "suppress-contact": "/api/tools/suppress-contact",
  "capture-outreach-disposition": "/api/tools/capture-outreach-disposition"
} as const;

export const ELEVENLABS_POST_CALL_WEBHOOK_PATH =
  "/api/webhooks/elevenlabs/post-call";

export type ElevenLabsToolName = keyof typeof ELEVENLABS_TOOL_ENDPOINT_PATHS;

export interface ElevenLabsToolEndpoint {
  name: ElevenLabsToolName;
  path: string;
  url: string;
}

export interface ElevenLabsRuntimeConfig {
  apiBaseUrl: string;
  apiKey?: string;
  agentId?: string;
  agentPhoneNumberId?: string;
  backendBaseUrl: string;
  defaultCallRecordingEnabled: boolean;
  postCallWebhookId?: string;
  postCallWebhookName: string;
  postCallWebhookSecret?: string;
  postCallWebhookUrl: string;
  toolSharedSecret?: string;
  toolUrls: Record<ElevenLabsToolName, string>;
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioFromNumber?: string;
}

export interface ElevenLabsOutboundRuntimeConfig
  extends ElevenLabsRuntimeConfig {
  apiKey: string;
  agentId: string;
  agentPhoneNumberId: string;
}

export interface ElevenLabsTwilioRuntimeConfig extends ElevenLabsRuntimeConfig {
  apiKey: string;
  agentId: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioFromNumber: string;
}

export function readElevenLabsRuntimeConfig(
  source: NodeJS.ProcessEnv = process.env
): ElevenLabsRuntimeConfig {
  const backendBaseUrl = getBackendBaseUrl(source);

  return {
    apiBaseUrl: getElevenLabsApiBaseUrl(source),
    apiKey: emptyToUndefined(source.ELEVENLABS_API_KEY),
    agentId: emptyToUndefined(source.ELEVENLABS_AGENT_ID),
    agentPhoneNumberId: emptyToUndefined(source.ELEVENLABS_AGENT_PHONE_NUMBER_ID),
    backendBaseUrl,
    defaultCallRecordingEnabled: parseBoolean(
      source.ELEVENLABS_CALL_RECORDING_ENABLED,
      false
    ),
    postCallWebhookId: emptyToUndefined(source.ELEVENLABS_POST_CALL_WEBHOOK_ID),
    postCallWebhookName:
      emptyToUndefined(source.ELEVENLABS_POST_CALL_WEBHOOK_NAME) ??
      ELEVENLABS_DEFAULT_POST_CALL_WEBHOOK_NAME,
    postCallWebhookSecret:
      emptyToUndefined(source.ELEVENLABS_POST_CALL_WEBHOOK_SECRET) ??
      emptyToUndefined(source.ELEVENLABS_WEBHOOK_SECRET),
    postCallWebhookUrl: getPostCallWebhookUrl(backendBaseUrl),
    toolSharedSecret:
      emptyToUndefined(source.ELEVENLABS_TOOL_SHARED_SECRET) ??
      emptyToUndefined(source.BACKEND_TOOL_SHARED_SECRET) ??
      emptyToUndefined(source.BACKEND_SHARED_SECRET) ??
      emptyToUndefined(source.N8N_WEBHOOK_SHARED_SECRET),
    toolUrls: getElevenLabsToolUrls(backendBaseUrl),
    twilioAccountSid: emptyToUndefined(source.TWILIO_ACCOUNT_SID),
    twilioAuthToken: emptyToUndefined(source.TWILIO_AUTH_TOKEN),
    twilioFromNumber: emptyToUndefined(source.TWILIO_FROM_NUMBER)
  };
}

export function readRequiredElevenLabsOutboundConfig(
  source: NodeJS.ProcessEnv = process.env
): ElevenLabsOutboundRuntimeConfig {
  const config = readElevenLabsRuntimeConfig(source);

  return {
    ...config,
    apiKey: requireConfigValue(config.apiKey, "ELEVENLABS_API_KEY"),
    agentId: requireConfigValue(config.agentId, "ELEVENLABS_AGENT_ID"),
    agentPhoneNumberId: requireConfigValue(
      config.agentPhoneNumberId,
      "ELEVENLABS_AGENT_PHONE_NUMBER_ID"
    )
  };
}

export function readRequiredElevenLabsTwilioConfig(
  source: NodeJS.ProcessEnv = process.env
): ElevenLabsTwilioRuntimeConfig {
  const config = readElevenLabsRuntimeConfig(source);

  return {
    ...config,
    apiKey: requireConfigValue(config.apiKey, "ELEVENLABS_API_KEY"),
    agentId: requireConfigValue(config.agentId, "ELEVENLABS_AGENT_ID"),
    twilioAccountSid: requireConfigValue(
      config.twilioAccountSid,
      "TWILIO_ACCOUNT_SID"
    ),
    twilioAuthToken: requireConfigValue(
      config.twilioAuthToken,
      "TWILIO_AUTH_TOKEN"
    ),
    twilioFromNumber: requireConfigValue(
      config.twilioFromNumber,
      "TWILIO_FROM_NUMBER"
    )
  };
}

export function getBackendBaseUrl(source: NodeJS.ProcessEnv = process.env): string {
  return normalizeBaseUrl(
    emptyToUndefined(source.BACKEND_BASE_URL) ??
      emptyToUndefined(source.BACKEND_PUBLIC_BASE_URL) ??
      emptyToUndefined(source.PUBLIC_BASE_URL) ??
      env.BACKEND_PUBLIC_BASE_URL ??
      env.PUBLIC_BASE_URL,
    "BACKEND_BASE_URL"
  );
}

export function getElevenLabsApiBaseUrl(
  source: NodeJS.ProcessEnv = process.env
): string {
  return normalizeBaseUrl(
    emptyToUndefined(source.ELEVENLABS_API_BASE_URL) ?? ELEVENLABS_API_BASE_URL,
    "ELEVENLABS_API_BASE_URL"
  );
}

export function getElevenLabsToolUrls(
  backendBaseUrl = getBackendBaseUrl()
): Record<ElevenLabsToolName, string> {
  const entries = Object.entries(ELEVENLABS_TOOL_ENDPOINT_PATHS) as Array<
    [ElevenLabsToolName, string]
  >;

  return Object.fromEntries(
    entries.map(([name, toolPath]) => [name, joinUrl(backendBaseUrl, toolPath)])
  ) as Record<ElevenLabsToolName, string>;
}

export function listElevenLabsToolEndpoints(
  backendBaseUrl = getBackendBaseUrl()
): ElevenLabsToolEndpoint[] {
  return (
    Object.entries(ELEVENLABS_TOOL_ENDPOINT_PATHS) as Array<
      [ElevenLabsToolName, string]
    >
  ).map(([name, toolPath]) => ({
    name,
    path: toolPath,
    url: joinUrl(backendBaseUrl, toolPath)
  }));
}

export function getPostCallWebhookUrl(
  backendBaseUrl = getBackendBaseUrl()
): string {
  return joinUrl(backendBaseUrl, ELEVENLABS_POST_CALL_WEBHOOK_PATH);
}

export function joinUrl(baseUrl: string, pathname: string): string {
  const normalizedPath = pathname.replace(/^\/+/, "");
  return new URL(normalizedPath, `${normalizeBaseUrl(baseUrl)}/`).toString();
}

export function normalizeBaseUrl(
  value: string,
  label = "base URL"
): string {
  try {
    const url = new URL(value);
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    throw new Error(`${label} must be a valid absolute URL. Received: ${value}`);
  }
}

function requireConfigValue(value: string | undefined, envName: string): string {
  if (!value) {
    throw new Error(`Missing required environment variable: ${envName}`);
  }
  return value;
}

function emptyToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (!value) return defaultValue;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}
