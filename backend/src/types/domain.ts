export type LeadStatus =
  | "ready_for_call"
  | "calling"
  | "booked"
  | "nurture"
  | "needs_human_followup"
  | "not_qualified"
  | "wrong_number"
  | "do_not_call";

export type QualificationStatus = "qualified" | "borderline" | "not_qualified" | "suppressed";

export type SuppressReason = "do_not_call" | "wrong_number" | "no_consent";

export type ActivityDisposition =
  | "qualified"
  | "handoff"
  | "nurture"
  | "not_qualified"
  | "data_issue"
  | "compliance"
  | "pending";

export type AttioPrimitive = string | number | boolean | null;

export type AttioValuePayload =
  | AttioPrimitive
  | AttioPrimitive[]
  | Record<string, unknown>
  | Array<Record<string, unknown>>;

export type AttioValuesPayload = Record<string, AttioValuePayload | undefined>;

export interface AttioAttributeValue {
  value?: unknown;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  original_email_address?: string;
  email_address?: string;
  original_phone_number?: string;
  target_record_id?: string;
  [key: string]: unknown;
}

export type AttioAttributeValues = Record<string, AttioAttributeValue[] | undefined>;

export interface AttioListEntry {
  id?: {
    entry_id?: string;
    [key: string]: unknown;
  };
  entry_id?: string;
  list_api_slug?: string;
  parent_object?: string;
  parent_record_id?: string;
  entry_values?: AttioAttributeValues;
  [key: string]: unknown;
}

export interface AttioRecord {
  id?: {
    record_id?: string;
    [key: string]: unknown;
  };
  values?: AttioAttributeValues;
  [key: string]: unknown;
}

export interface LeadDeskEntryValues {
  lead_id?: string;
  lead_created_at?: string;
  lead_source?: string;
  opt_in_status?: string;
  opt_in_timestamp?: string;
  priority?: string;
  owner_name?: string;
  lead_status?: LeadStatus | string;
  last_touch_summary?: string;
  next_call_window_local?: string;
  call_attempts?: number;
  last_call_at?: string;
  last_call_outcome?: string;
  interest_level?: string;
  qualified_budget?: boolean;
  booked_strategy_call?: boolean;
  booked_time_local?: string;
  human_followup_needed?: boolean;
  dnc_status?: string;
  elevenlabs_conversation_id?: string;
}

export interface PersonValues {
  lead_id?: string;
  current_city?: string;
  current_state?: string;
  timezone?: string;
  company_type?: string;
  household_income_band?: string;
  liquid_capital_band?: string;
  investment_experience?: string;
  target_markets?: string;
  property_type?: string;
  timeline?: string;
  notes?: string;
  job_title?: string;
  description?: string;
}

export interface LeadPersonContext {
  recordId: string;
  leadId?: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string;
  email?: string;
  timezone: string;
  currentCity: string;
  currentState: string;
  jobTitle: string;
  householdIncomeBand: string;
  liquidCapitalBand: string;
  investmentExperience: string;
  targetMarkets: string;
  propertyType: string;
  timeline: string;
  notes: string;
}

export interface EligibleLeadSelection {
  entryId: string;
  personRecordId: string;
  leadId?: string;
  leadSource: string;
  priority: string;
  owner: string;
  nextCallWindowLocal: string;
  callAttempts: number;
  lockedAt: string;
  queueSummary: string;
  rawEntry: AttioListEntry;
}

export interface OutboundLeadContext extends EligibleLeadSelection {
  leadId: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string;
  email?: string;
  timezone: string;
  currentCity: string;
  currentState: string;
  jobTitle: string;
  householdIncomeBand: string;
  liquidCapitalBand: string;
  investmentExperience: string;
  targetMarkets: string;
  propertyType: string;
  timeline: string;
  notes: string;
}

export interface CallActivityValues {
  activity_id: string;
  lead: string;
  lead_id: string;
  logged_at: string;
  channel?: string;
  attempt_number?: number;
  agent_name?: string;
  outcome?: string;
  disposition?: ActivityDisposition | string;
  summary?: string;
  next_step?: string;
  crm_updated?: boolean;
  source_platform?: string;
  elevenlabs_conversation_id?: string;
  twilio_call_sid?: string;
}

export interface MeetingValues {
  meeting_id: string;
  lead: string;
  lead_id: string;
  scheduled_at: string;
  timezone?: string;
  meeting_type?: string;
  advisor?: string;
  status?: string;
  booking_source?: string;
  notes?: string;
}

export interface BookingSlot {
  slot_start_iso: string;
  slot_token: string;
  spoken_label: string;
}

export interface CheckBookingSlotsRequest {
  leadId?: string;
  timezone?: string;
  preferredWindow?: string;
  owner?: string;
  email?: string;
  phoneNumber?: string;
}

export interface CheckBookingSlotsResponse {
  status: "success";
  advisor_name: string;
  timezone: string;
  available_slots: BookingSlot[];
}

export interface ReserveStrategyCallRequest {
  leadId?: string;
  slotStartIso?: string;
  slotToken?: string;
  conversationId?: string;
  timezone?: string;
  owner?: string;
  email?: string;
  phoneNumber?: string;
}

export interface CreateHumanFollowupRequest {
  leadId?: string;
  conversationId?: string;
  reason?: string;
  summary?: string;
  owner?: string;
  preferredWindow?: string;
  urgency?: "low" | "medium" | "high" | string;
  email?: string;
  phoneNumber?: string;
}

export interface SuppressContactRequest {
  leadId?: string;
  conversationId?: string;
  suppressReason?: SuppressReason | string;
  summary?: string;
  phoneNumber?: string;
}

export interface CaptureOutreachDispositionRequest {
  leadId?: string;
  conversationId?: string;
  outcome?: string;
  qualificationStatus?: QualificationStatus | string;
  summary?: string;
  budgetBand?: string;
  timeline?: string;
  targetMarkets?: string;
  bookedStrategyCall?: boolean;
  followupRequested?: boolean;
  doNotCall?: boolean;
  wrongNumber?: boolean;
}

export interface ElevenLabsPostCallEvent {
  type?: string;
  data?: {
    agent_id?: string;
    conversation_id?: string;
    failure_reason?: string;
    analysis?: {
      transcript_summary?: string;
      data_collection_results?: Record<string, unknown>;
    };
    metadata?: {
      body?: Record<string, unknown>;
      twilio_call_sid?: string;
      [key: string]: unknown;
    };
    conversation_initiation_client_data?: {
      dynamic_variables?: Record<string, unknown>;
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface CrmActionResult<TBody extends Record<string, unknown> = Record<string, unknown>> {
  statusCode: number;
  responseBody: TBody;
  entryId?: string;
  personRecordId?: string;
  leadId?: string;
  entryUpdateValues?: LeadDeskEntryValues;
  activityValues?: CallActivityValues;
  meetingValues?: MeetingValues;
}
