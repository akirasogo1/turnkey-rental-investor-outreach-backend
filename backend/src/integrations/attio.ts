import { env } from "../config/env.js";
import type {
  AttioAttributeValue,
  AttioListEntry,
  AttioRecord,
  AttioValuePayload,
  AttioValuesPayload,
  CallActivityValues,
  LeadDeskEntryValues,
  MeetingValues,
  PersonValues
} from "../types/domain.js";

export const DEFAULT_ATTIO_BASE_URL = "https://api.attio.com";
export const DEFAULT_LEAD_LIST_SLUG =
  env.ATTIO_LIST_SLUG || "turnkey_rental_lead_desk";
export const DEFAULT_CALL_ACTIVITY_OBJECT_SLUG =
  env.ATTIO_CALL_ACTIVITY_OBJECT_SLUG || "turnkey_call_activities";
export const DEFAULT_MEETING_OBJECT_SLUG =
  env.ATTIO_MEETING_OBJECT_SLUG || "turnkey_meetings";
export const PEOPLE_OBJECT_SLUG = "people";

interface AttioCollectionResponse<T> {
  data?: T[];
  [key: string]: unknown;
}

interface AttioSingleResponse<T> {
  data?: T;
  [key: string]: unknown;
}

export interface AttioQueryBody {
  limit?: number;
  offset?: number;
  filter?: unknown;
  sorts?: unknown;
  [key: string]: unknown;
}

export interface AttioRequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface AttioClientOptions {
  token?: string;
  baseUrl?: string;
  leadListSlug?: string;
  callActivityObjectSlug?: string;
  meetingObjectSlug?: string;
}

export class AttioRequestError extends Error {
  public readonly endpoint: string;
  public readonly statusCode: number;
  public readonly statusText: string;
  public readonly responseBody: unknown;

  constructor(endpoint: string, statusCode: number, statusText: string, responseBody: unknown) {
    super(
      `Attio request failed for ${endpoint}: ${statusCode} ${statusText} ${JSON.stringify(
        responseBody
      )}`
    );
    this.name = "AttioRequestError";
    this.endpoint = endpoint;
    this.statusCode = statusCode;
    this.statusText = statusText;
    this.responseBody = responseBody;
  }
}

export class AttioClient {
  public readonly baseUrl: string;
  public readonly leadListSlug: string;
  public readonly callActivityObjectSlug: string;
  public readonly meetingObjectSlug: string;

  private readonly configuredToken?: string;

  constructor(options: AttioClientOptions = {}) {
    this.configuredToken = options.token;
    this.baseUrl = trimTrailingSlash(
      options.baseUrl || env.ATTIO_API_BASE_URL || DEFAULT_ATTIO_BASE_URL
    );
    this.leadListSlug = options.leadListSlug || DEFAULT_LEAD_LIST_SLUG;
    this.callActivityObjectSlug =
      options.callActivityObjectSlug || DEFAULT_CALL_ACTIVITY_OBJECT_SLUG;
    this.meetingObjectSlug = options.meetingObjectSlug || DEFAULT_MEETING_OBJECT_SLUG;
  }

  async request<TResponse>(endpoint: string, options: AttioRequestOptions = {}): Promise<TResponse> {
    const response = await fetch(this.toUrl(endpoint), {
      method: options.method || "GET",
      headers: {
        Authorization: `Bearer ${this.getToken()}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        ...options.headers
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });

    const responseBody = await safeJson(response);
    if (!response.ok) {
      throw new AttioRequestError(endpoint, response.status, response.statusText, responseBody);
    }

    return responseBody as TResponse;
  }

  async queryListEntries(
    listSlug = this.leadListSlug,
    query: AttioQueryBody = {}
  ): Promise<AttioListEntry[]> {
    const response = await this.request<AttioCollectionResponse<AttioListEntry>>(
      `/v2/lists/${encodeURIComponent(listSlug)}/entries/query`,
      {
        method: "POST",
        body: {
          limit: 100,
          ...query
        }
      }
    );

    return response.data || [];
  }

  async queryLeadDeskEntries(query: AttioQueryBody = {}): Promise<AttioListEntry[]> {
    return this.queryListEntries(this.leadListSlug, query);
  }

  async getListEntry(entryId: string, listSlug = this.leadListSlug): Promise<AttioListEntry> {
    const response = await this.request<AttioSingleResponse<AttioListEntry>>(
      `/v2/lists/${encodeURIComponent(listSlug)}/entries/${encodeURIComponent(entryId)}`
    );

    if (!response.data) {
      throw new Error(`Attio list entry ${entryId} was not returned by the API.`);
    }

    return response.data;
  }

  async getPersonRecord(recordId: string): Promise<AttioRecord> {
    const response = await this.request<AttioSingleResponse<AttioRecord>>(
      `/v2/objects/${PEOPLE_OBJECT_SLUG}/records/${encodeURIComponent(recordId)}`
    );

    if (!response.data) {
      throw new Error(`Attio person record ${recordId} was not returned by the API.`);
    }

    return response.data;
  }

  async getPersonEntries(recordId: string): Promise<AttioListEntry[]> {
    const response = await this.request<AttioCollectionResponse<AttioListEntry>>(
      `/v2/objects/${PEOPLE_OBJECT_SLUG}/records/${encodeURIComponent(recordId)}/entries`
    );

    return response.data || [];
  }

  async findLeadDeskEntryForPerson(recordId: string): Promise<AttioListEntry | null> {
    const entries = await this.getPersonEntries(recordId);
    return entries.find((entry) => entry.list_api_slug === this.leadListSlug) || null;
  }

  async findLeadDeskEntryByLeadId(leadId: string, limit = 100): Promise<AttioListEntry | null> {
    const entries = await this.queryLeadDeskEntries({ limit });
    return (
      entries.find((entry) => toStringValue(readEntryValue(entry, "lead_id")) === leadId) || null
    );
  }

  async patchListEntry(
    entryId: string,
    entryValues: AttioValuesPayload,
    listSlug = this.leadListSlug
  ): Promise<AttioListEntry> {
    const response = await this.request<AttioSingleResponse<AttioListEntry>>(
      `/v2/lists/${encodeURIComponent(listSlug)}/entries/${encodeURIComponent(entryId)}`,
      {
        method: "PATCH",
        body: {
          data: {
            entry_values: compactAttioValues(entryValues)
          }
        }
      }
    );

    if (!response.data) {
      throw new Error(`Attio list entry ${entryId} was not returned after patch.`);
    }

    return response.data;
  }

  async patchLeadDeskEntry(
    entryId: string,
    entryValues: LeadDeskEntryValues
  ): Promise<AttioListEntry> {
    return this.patchListEntry(entryId, entryValues as AttioValuesPayload, this.leadListSlug);
  }

  async patchPersonRecord(
    recordId: string,
    values: PersonValues | AttioValuesPayload
  ): Promise<AttioRecord> {
    const response = await this.request<AttioSingleResponse<AttioRecord>>(
      `/v2/objects/${PEOPLE_OBJECT_SLUG}/records/${encodeURIComponent(recordId)}`,
      {
        method: "PATCH",
        body: {
          data: {
            values: compactAttioValues(values as AttioValuesPayload)
          }
        }
      }
    );

    if (!response.data) {
      throw new Error(`Attio person record ${recordId} was not returned after patch.`);
    }

    return response.data;
  }

  async upsertRecord(
    objectSlug: string,
    matchingAttribute: string,
    values: AttioValuesPayload
  ): Promise<AttioRecord> {
    const response = await this.request<AttioSingleResponse<AttioRecord>>(
      `/v2/objects/${encodeURIComponent(
        objectSlug
      )}/records?matching_attribute=${encodeURIComponent(matchingAttribute)}`,
      {
        method: "PUT",
        body: {
          data: {
            values: compactAttioValues(values)
          }
        }
      }
    );

    if (!response.data) {
      throw new Error(`Attio ${objectSlug} record was not returned after upsert.`);
    }

    return response.data;
  }

  async upsertActivity(values: CallActivityValues): Promise<AttioRecord> {
    return this.upsertRecord(
      this.callActivityObjectSlug,
      "activity_id",
      values as unknown as AttioValuesPayload
    );
  }

  async upsertMeeting(values: MeetingValues): Promise<AttioRecord> {
    return this.upsertRecord(
      this.meetingObjectSlug,
      "meeting_id",
      values as unknown as AttioValuesPayload
    );
  }

  private toUrl(endpoint: string): string {
    if (endpoint.startsWith("http://") || endpoint.startsWith("https://")) {
      return endpoint;
    }

    return `${this.baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
  }

  private getToken(): string {
    const token =
      this.configuredToken ||
      env.ATTIO_API_KEY ||
      env.ATTIO_PERSONAL_ACCESS_TOKEN ||
      process.env.ATTIO_PERSONAL_ACCESS_TOKEN ||
      process.env.ATTIO_API_KEY;

    if (!token) {
      throw new Error(
        "Missing Attio API token. Set ATTIO_API_KEY or ATTIO_PERSONAL_ACCESS_TOKEN."
      );
    }

    return token;
  }
}

let sharedClient: AttioClient | null = null;

export function getAttioClient(): AttioClient {
  sharedClient ||= new AttioClient();
  return sharedClient;
}

export function getEntryId(entry: AttioListEntry): string | undefined {
  return entry.id?.entry_id || entry.entry_id;
}

export function getRecordId(record: AttioRecord): string | undefined {
  return record.id?.record_id;
}

export function readEntryValue(entry: AttioListEntry, slug: string): unknown {
  const first = firstAttributeValue(entry.entry_values?.[slug]);
  if (!first) {
    return undefined;
  }

  return first.value ?? first.full_name ?? first.target_record_id ?? undefined;
}

export function readRecordValue(record: AttioRecord, slug: string): unknown {
  const first = firstAttributeValue(record.values?.[slug]);
  if (!first) {
    return undefined;
  }

  return (
    first.value ??
    first.full_name ??
    first.first_name ??
    first.original_email_address ??
    first.email_address ??
    first.original_phone_number ??
    first.target_record_id ??
    undefined
  );
}

export function readRecordName(record: AttioRecord): { firstName: string; lastName: string } {
  const first = firstAttributeValue(record.values?.name);

  return {
    firstName: typeof first?.first_name === "string" ? first.first_name : "",
    lastName: typeof first?.last_name === "string" ? first.last_name : ""
  };
}

export function toStringValue(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return undefined;
}

export function toNumberValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}

export function toBooleanValue(value: unknown): boolean | undefined {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    if (value === "true") {
      return true;
    }

    if (value === "false") {
      return false;
    }
  }

  return undefined;
}

export function compactAttioValues(values: AttioValuesPayload): Record<string, AttioValuePayload> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined)
  ) as Record<string, AttioValuePayload>;
}

function firstAttributeValue(values: AttioAttributeValue[] | undefined): AttioAttributeValue | null {
  return values && values.length > 0 ? values[0] : null;
}

async function safeJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}
