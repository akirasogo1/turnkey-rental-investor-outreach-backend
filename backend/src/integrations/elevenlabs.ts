import { BadRequestError } from "../lib/errors.js";
import {
  readElevenLabsRuntimeConfig,
  type ElevenLabsRuntimeConfig
} from "../services/elevenlabs-config.js";
import type { OutboundLeadContext } from "../types/domain.js";

export type DynamicVariableValue = string | number | boolean | null;
export type DynamicVariables = Record<string, DynamicVariableValue | undefined>;
export type JsonObject = Record<string, unknown>;

export interface ConversationInitiationClientData {
  dynamic_variables?: DynamicVariables;
  conversation_config_override?: JsonObject;
  custom_llm_extra_body?: JsonObject;
  user_id?: string;
  source_info?: JsonObject;
  [key: string]: unknown;
}

export interface ElevenLabsOutboundCallInput {
  toNumber: string;
  agentId?: string;
  agentPhoneNumberId?: string;
  callRecordingEnabled?: boolean;
  conversationInitiationClientData?: ConversationInitiationClientData;
  dynamicVariables?: DynamicVariables;
  telephonyCallConfig?: JsonObject;
}

export interface ElevenLabsOutboundCallRequestBody {
  agent_id: string;
  agent_phone_number_id: string;
  to_number: string;
  call_recording_enabled?: boolean;
  conversation_initiation_client_data?: ConversationInitiationClientData;
  telephony_call_config?: JsonObject;
}

export interface ElevenLabsOutboundCallResponse {
  success?: boolean;
  message?: string;
  conversation_id?: string | null;
  conversationId?: string | null;
  callSid?: string | null;
  [key: string]: unknown;
}

export interface ElevenLabsWorkspaceWebhook {
  webhook_id?: string;
  id?: string;
  name?: string;
  webhook_url?: string;
  url?: string;
  is_disabled?: boolean;
  is_auto_disabled?: boolean;
  auth_type?: string;
  settings?: {
    name?: string;
    webhook_url?: string;
    auth_type?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface ElevenLabsCreateWebhookResponse {
  webhook_id: string;
  webhook_secret?: string | null;
}

export interface ElevenLabsPhoneNumber {
  phone_number_id?: string;
  id?: string;
  phone_number?: string;
  label?: string;
  provider?: string;
  agent_id?: string | null;
  [key: string]: unknown;
}

export interface ElevenLabsPostCallWebhookEvent {
  type: "post_call_transcription" | "post_call_audio" | "call_initiation_failure" | string;
  event_timestamp: number | string;
  data: {
    agent_id?: string;
    conversation_id?: string;
    status?: string;
    failure_reason?: string;
    analysis?: {
      call_successful?: string;
      transcript_summary?: string;
      data_collection_results?: JsonObject;
      [key: string]: unknown;
    };
    conversation_initiation_client_data?: ConversationInitiationClientData;
    metadata?: JsonObject;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface ElevenLabsClientOptions {
  apiKey?: string;
  apiBaseUrl?: string;
  defaultAgentId?: string;
  defaultAgentPhoneNumberId?: string;
  defaultCallRecordingEnabled?: boolean;
  fetchImpl?: typeof fetch;
}

interface RequestOptions {
  method?: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
}

export class ElevenLabsApiError extends Error {
  public readonly body: unknown;
  public readonly method: string;
  public readonly statusCode: number;
  public readonly url: string;

  constructor(args: {
    body: unknown;
    method: string;
    statusCode: number;
    url: string;
  }) {
    super(
      `ElevenLabs API request failed: ${args.method} ${args.url} returned ${args.statusCode}`
    );
    this.name = "ElevenLabsApiError";
    this.body = args.body;
    this.method = args.method;
    this.statusCode = args.statusCode;
    this.url = args.url;
  }
}

export class ElevenLabsClient {
  private readonly apiBaseUrl: string;
  private readonly apiKey?: string;
  private readonly defaultAgentId?: string;
  private readonly defaultAgentPhoneNumberId?: string;
  private readonly defaultCallRecordingEnabled: boolean;
  private readonly fetchImpl: typeof fetch;

  constructor();
  constructor(apiKey: string, agentId?: string, agentPhoneNumberId?: string);
  constructor(options: ElevenLabsClientOptions);
  constructor(
    optionsOrApiKey?: ElevenLabsClientOptions | string,
    agentId?: string,
    agentPhoneNumberId?: string
  ) {
    const runtimeConfig = readElevenLabsRuntimeConfig();
    const options =
      typeof optionsOrApiKey === "string"
        ? {
            apiKey: optionsOrApiKey,
            defaultAgentId: agentId,
            defaultAgentPhoneNumberId: agentPhoneNumberId
          }
        : optionsOrApiKey ?? {};

    this.apiBaseUrl = (options.apiBaseUrl ?? runtimeConfig.apiBaseUrl).replace(
      /\/+$/,
      ""
    );
    this.apiKey = options.apiKey ?? runtimeConfig.apiKey;
    this.defaultAgentId = options.defaultAgentId ?? runtimeConfig.agentId;
    this.defaultAgentPhoneNumberId =
      options.defaultAgentPhoneNumberId ?? runtimeConfig.agentPhoneNumberId;
    this.defaultCallRecordingEnabled =
      options.defaultCallRecordingEnabled ??
      runtimeConfig.defaultCallRecordingEnabled;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async startOutboundCall(
    input: ElevenLabsOutboundCallInput | ElevenLabsOutboundCallRequestBody
  ): Promise<ElevenLabsOutboundCallResponse> {
    const body = buildOutboundCallPayload(input, {
      agentId: this.defaultAgentId,
      agentPhoneNumberId: this.defaultAgentPhoneNumberId,
      callRecordingEnabled: this.defaultCallRecordingEnabled
    });

    return this.request<ElevenLabsOutboundCallResponse>(
      "/convai/twilio/outbound-call",
      {
        method: "POST",
        body
      }
    );
  }

  async launchOutboundCall(
    context: OutboundLeadContext
  ): Promise<ElevenLabsOutboundCallResponse> {
    if (!context.phoneNumber) {
      throw new BadRequestError("lead_missing_phone_number");
    }

    return this.startOutboundCall({
      toNumber: context.phoneNumber,
      dynamicVariables: toDynamicVariables(context)
    });
  }

  async listWorkspaceWebhooks(
    includeUsages = false
  ): Promise<ElevenLabsWorkspaceWebhook[]> {
    const response = await this.request<unknown>("/workspace/webhooks", {
      query: includeUsages ? { include_usages: true } : undefined
    });

    if (Array.isArray(response)) {
      return response as ElevenLabsWorkspaceWebhook[];
    }

    const record = asRecord(response);
    return asArray(record.webhooks) ?? asArray(record.data) ?? [];
  }

  async createWorkspaceWebhook(args: {
    name: string;
    webhookUrl: string;
    authType?: "hmac";
  }): Promise<ElevenLabsCreateWebhookResponse> {
    return this.request<ElevenLabsCreateWebhookResponse>("/workspace/webhooks", {
      method: "POST",
      body: {
        settings: {
          auth_type: args.authType ?? "hmac",
          name: args.name,
          webhook_url: args.webhookUrl
        }
      }
    });
  }

  async updateWorkspaceWebhook(
    webhookId: string,
    args: {
      isDisabled: boolean;
      name: string;
      retryEnabled?: boolean;
    }
  ): Promise<{ status: string; [key: string]: unknown }> {
    return this.request<{ status: string }>(`/workspace/webhooks/${webhookId}`, {
      method: "PATCH",
      body: {
        is_disabled: args.isDisabled,
        name: args.name,
        retry_enabled: args.retryEnabled
      }
    });
  }

  async upsertPostCallWebhook(args: {
    name: string;
    webhookUrl: string;
    configuredWebhookId?: string;
    enableRetries?: boolean;
  }): Promise<{
    created: boolean;
    webhook: ElevenLabsWorkspaceWebhook;
    webhookId: string;
    webhookSecret?: string;
  }> {
    const webhooks = await this.listWorkspaceWebhooks(true);
    const existing =
      webhooks.find(
        (candidate) =>
          args.configuredWebhookId &&
          getWorkspaceWebhookId(candidate) === args.configuredWebhookId
      ) ??
      webhooks.find(
        (candidate) => getWorkspaceWebhookUrl(candidate) === args.webhookUrl
      ) ??
      webhooks.find((candidate) => getWorkspaceWebhookName(candidate) === args.name);

    if (existing) {
      const webhookId = requireValue(getWorkspaceWebhookId(existing), "webhookId");
      await this.updateWorkspaceWebhook(webhookId, {
        isDisabled: false,
        name: args.name,
        retryEnabled: args.enableRetries ?? true
      });

      return {
        created: false,
        webhook: existing,
        webhookId
      };
    }

    const created = await this.createWorkspaceWebhook({
      name: args.name,
      webhookUrl: args.webhookUrl,
      authType: "hmac"
    });

    await this.updateWorkspaceWebhook(created.webhook_id, {
      isDisabled: false,
      name: args.name,
      retryEnabled: args.enableRetries ?? true
    });

    return {
      created: true,
      webhook: {
        webhook_id: created.webhook_id,
        name: args.name,
        webhook_url: args.webhookUrl,
        auth_type: "hmac",
        is_disabled: false
      },
      webhookId: created.webhook_id,
      webhookSecret: created.webhook_secret ?? undefined
    };
  }

  async getAgent(agentId = this.defaultAgentId): Promise<JsonObject> {
    return this.request<JsonObject>(`/convai/agents/${requireValue(agentId, "agentId")}`);
  }

  async updateAgent(agentId: string, patch: JsonObject): Promise<JsonObject> {
    return this.request<JsonObject>(`/convai/agents/${agentId}`, {
      method: "PATCH",
      body: patch
    });
  }

  async configureAgentPostCallWebhook(args: {
    webhookId: string;
    agentId?: string;
    events?: string[];
    sendAudio?: boolean;
  }): Promise<JsonObject> {
    const configuredAgentId = requireValue(args.agentId ?? this.defaultAgentId, "agentId");
    const agent = await this.getAgent(configuredAgentId);
    const platformSettings = copyRecord(agent.platform_settings);
    const workspaceOverrides = copyRecord(platformSettings.workspace_overrides);
    const webhooks = copyRecord(workspaceOverrides.webhooks);

    workspaceOverrides.webhooks = {
      ...webhooks,
      post_call_webhook_id: args.webhookId,
      events: args.events ?? ["transcript"],
      send_audio: args.sendAudio ?? false
    };
    platformSettings.workspace_overrides = workspaceOverrides;

    return this.updateAgent(configuredAgentId, {
      platform_settings: platformSettings
    });
  }

  async listPhoneNumbers(): Promise<ElevenLabsPhoneNumber[]> {
    const response = await this.request<unknown>("/convai/phone-numbers");

    if (Array.isArray(response)) {
      return response as ElevenLabsPhoneNumber[];
    }

    const record = asRecord(response);
    return asArray(record.phone_numbers) ?? asArray(record.data) ?? [];
  }

  async getPhoneNumber(phoneNumberId: string): Promise<ElevenLabsPhoneNumber> {
    return this.request<ElevenLabsPhoneNumber>(
      `/convai/phone-numbers/${phoneNumberId}`
    );
  }

  async importTwilioPhoneNumber(args: {
    phoneNumber: string;
    label: string;
    twilioAccountSid: string;
    twilioAuthToken: string;
  }): Promise<ElevenLabsPhoneNumber> {
    return this.request<ElevenLabsPhoneNumber>("/convai/phone-numbers", {
      method: "POST",
      body: {
        phone_number: normalizePhoneNumber(args.phoneNumber),
        label: args.label,
        sid: args.twilioAccountSid,
        token: args.twilioAuthToken
      }
    });
  }

  async assignPhoneNumberToAgent(args: {
    phoneNumberId: string;
    agentId?: string;
    label?: string;
  }): Promise<ElevenLabsPhoneNumber> {
    return this.request<ElevenLabsPhoneNumber>(
      `/convai/phone-numbers/${args.phoneNumberId}`,
      {
        method: "PATCH",
        body: {
          agent_id: requireValue(args.agentId ?? this.defaultAgentId, "agentId"),
          label: args.label
        }
      }
    );
  }

  async ensureTwilioPhoneNumber(args: {
    phoneNumber: string;
    label: string;
    twilioAccountSid: string;
    twilioAuthToken: string;
    agentId?: string;
    phoneNumberId?: string;
  }): Promise<{ imported: boolean; phoneNumber: ElevenLabsPhoneNumber }> {
    const normalizedPhoneNumber = normalizePhoneNumber(args.phoneNumber);
    const existing = args.phoneNumberId
      ? await this.getPhoneNumber(args.phoneNumberId).catch(() => undefined)
      : (await this.listPhoneNumbers()).find(
          (candidate) =>
            candidate.phone_number &&
            normalizePhoneNumber(candidate.phone_number) === normalizedPhoneNumber
        );
    const phoneNumber =
      existing ??
      (await this.importTwilioPhoneNumber({
        phoneNumber: normalizedPhoneNumber,
        label: args.label,
        twilioAccountSid: args.twilioAccountSid,
        twilioAuthToken: args.twilioAuthToken
      }));
    const phoneNumberId = getPhoneNumberId(phoneNumber);

    if (!phoneNumberId) {
      throw new Error("ElevenLabs did not return a phone number id.");
    }

    const assigned = await this.assignPhoneNumberToAgent({
      phoneNumberId,
      agentId: args.agentId,
      label: args.label
    });

    return {
      imported: !existing,
      phoneNumber: assigned
    };
  }

  private async request<T>(pathname: string, options: RequestOptions = {}): Promise<T> {
    const method = options.method ?? "GET";
    const apiKey = requireValue(this.apiKey, "ELEVENLABS_API_KEY");
    const url = new URL(pathname.replace(/^\/+/, ""), `${this.apiBaseUrl}/`);

    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }

    const response = await this.fetchImpl(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": apiKey
      },
      body: options.body === undefined ? undefined : JSON.stringify(compact(options.body))
    });
    const parsedBody = await parseResponseBody(response);

    if (!response.ok) {
      throw new ElevenLabsApiError({
        body: parsedBody,
        method,
        statusCode: response.status,
        url: url.toString()
      });
    }

    return parsedBody as T;
  }
}

export function createElevenLabsClient(
  runtimeConfig: ElevenLabsRuntimeConfig = readElevenLabsRuntimeConfig()
): ElevenLabsClient {
  return new ElevenLabsClient({
    apiKey: runtimeConfig.apiKey,
    apiBaseUrl: runtimeConfig.apiBaseUrl,
    defaultAgentId: runtimeConfig.agentId,
    defaultAgentPhoneNumberId: runtimeConfig.agentPhoneNumberId,
    defaultCallRecordingEnabled: runtimeConfig.defaultCallRecordingEnabled
  });
}

export function buildOutboundCallPayload(
  input: ElevenLabsOutboundCallInput | ElevenLabsOutboundCallRequestBody,
  defaults: {
    agentId?: string;
    agentPhoneNumberId?: string;
    callRecordingEnabled?: boolean;
  } = {}
): ElevenLabsOutboundCallRequestBody {
  if (isOutboundRequestBody(input)) {
    return compact({
      agent_id: input.agent_id || defaults.agentId,
      agent_phone_number_id:
        input.agent_phone_number_id || defaults.agentPhoneNumberId,
      to_number: normalizePhoneNumber(input.to_number),
      call_recording_enabled:
        input.call_recording_enabled ?? defaults.callRecordingEnabled,
      conversation_initiation_client_data:
        input.conversation_initiation_client_data,
      telephony_call_config: input.telephony_call_config
    }) as ElevenLabsOutboundCallRequestBody;
  }

  return compact({
    agent_id: requireValue(input.agentId ?? defaults.agentId, "agentId"),
    agent_phone_number_id: requireValue(
      input.agentPhoneNumberId ?? defaults.agentPhoneNumberId,
      "agentPhoneNumberId"
    ),
    to_number: normalizePhoneNumber(input.toNumber),
    call_recording_enabled:
      input.callRecordingEnabled ?? defaults.callRecordingEnabled,
    conversation_initiation_client_data: mergeConversationInitiationClientData(
      input.conversationInitiationClientData,
      input.dynamicVariables
    ),
    telephony_call_config: input.telephonyCallConfig
  }) as ElevenLabsOutboundCallRequestBody;
}

export function mergeConversationInitiationClientData(
  data?: ConversationInitiationClientData,
  dynamicVariables?: DynamicVariables
): ConversationInitiationClientData | undefined {
  const cleanDynamicVariables = compact(dynamicVariables ?? {}) as DynamicVariables;
  const hasDynamicVariables = Object.keys(cleanDynamicVariables).length > 0;

  if (!data && !hasDynamicVariables) {
    return undefined;
  }

  return compact({
    ...(data ?? {}),
    dynamic_variables: {
      ...(data?.dynamic_variables ?? {}),
      ...(hasDynamicVariables ? cleanDynamicVariables : {})
    }
  }) as ConversationInitiationClientData;
}

export function parseElevenLabsPostCallEvent(
  rawBody: Buffer | string
): ElevenLabsPostCallWebhookEvent {
  const parsed = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody);

  if (!isElevenLabsPostCallWebhookEvent(parsed)) {
    throw new Error("Invalid ElevenLabs post-call webhook payload.");
  }

  return parsed;
}

export function isElevenLabsPostCallWebhookEvent(
  value: unknown
): value is ElevenLabsPostCallWebhookEvent {
  return (
    isRecord(value) &&
    typeof value.type === "string" &&
    (typeof value.event_timestamp === "number" ||
      typeof value.event_timestamp === "string") &&
    isRecord(value.data)
  );
}

export function getConversationId(response: ElevenLabsOutboundCallResponse): string {
  return String(response.conversation_id || response.conversationId || "");
}

export function getWorkspaceWebhookId(
  webhook: ElevenLabsWorkspaceWebhook
): string | undefined {
  return webhook.webhook_id ?? webhook.id;
}

export function getWorkspaceWebhookUrl(
  webhook: ElevenLabsWorkspaceWebhook
): string | undefined {
  return webhook.webhook_url ?? webhook.url ?? webhook.settings?.webhook_url;
}

export function getWorkspaceWebhookName(
  webhook: ElevenLabsWorkspaceWebhook
): string | undefined {
  return webhook.name ?? webhook.settings?.name;
}

export function getPhoneNumberId(
  phoneNumber: ElevenLabsPhoneNumber
): string | undefined {
  return phoneNumber.phone_number_id ?? phoneNumber.id;
}

export function normalizePhoneNumber(phoneNumber: string): string {
  const normalized = phoneNumber.trim().replace(/[^\d+]/g, "");

  if (!normalized.startsWith("+") || normalized.length < 8) {
    throw new BadRequestError("phone_number_must_be_e164");
  }

  return normalized;
}

export function maskPhoneNumber(phoneNumber: string): string {
  return normalizePhoneNumber(phoneNumber).replace(/\d(?=\d{4})/g, "*");
}

function toDynamicVariables(context: OutboundLeadContext): DynamicVariables {
  return {
    lead_id: context.leadId,
    secret__lead_id: context.leadId,
    secret__person_record_id: context.personRecordId,
    secret__list_entry_id: context.entryId,
    first_name: context.firstName,
    last_name: context.lastName,
    lead_source: context.leadSource,
    owner: context.owner,
    priority: context.priority,
    current_city: context.currentCity,
    current_state: context.currentState,
    job_title: context.jobTitle,
    timezone: context.timezone,
    timeline: context.timeline,
    target_markets: context.targetMarkets,
    property_type: context.propertyType,
    investment_experience: context.investmentExperience,
    household_income_band: context.householdIncomeBand,
    liquid_capital_band: context.liquidCapitalBand,
    next_call_window_local: context.nextCallWindowLocal,
    notes: context.notes,
    phone_number: context.phoneNumber,
    email: context.email
  };
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();

  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function isOutboundRequestBody(
  value: ElevenLabsOutboundCallInput | ElevenLabsOutboundCallRequestBody
): value is ElevenLabsOutboundCallRequestBody {
  return "to_number" in value;
}

function requireValue(value: string | undefined, label: string): string {
  if (!value) {
    throw new BadRequestError(`missing_${label}`);
  }

  return value;
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): JsonObject {
  return isRecord(value) ? value : {};
}

function copyRecord(value: unknown): JsonObject {
  return isRecord(value) ? { ...value } : {};
}

function asArray<T = JsonObject>(value: unknown): T[] | undefined {
  return Array.isArray(value) ? (value as T[]) : undefined;
}

function compact(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => compact(item));
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entryValue]) => entryValue !== undefined)
      .map(([key, entryValue]) => [key, compact(entryValue)])
  );
}
