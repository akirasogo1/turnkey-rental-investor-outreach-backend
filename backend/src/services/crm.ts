import {
  AttioClient,
  getAttioClient,
  getEntryId,
  readEntryValue,
  readRecordName,
  readRecordValue,
  toBooleanValue,
  toNumberValue,
  toStringValue
} from "../integrations/attio.js";
import {
  DEFAULT_ADVISOR_NAME,
  DEFAULT_TIMEZONE,
  validateSlotToken
} from "./availability.js";
import type {
  AttioListEntry,
  AttioRecord,
  CallActivityValues,
  CaptureOutreachDispositionRequest,
  CreateHumanFollowupRequest,
  CrmActionResult,
  EligibleLeadSelection,
  ElevenLabsPostCallEvent,
  LeadDeskEntryValues,
  LeadPersonContext,
  LeadStatus,
  MeetingValues,
  OutboundLeadContext,
  ReserveStrategyCallRequest,
  SuppressContactRequest
} from "../types/domain.js";

const QUEUED_OUTCOMES = new Set(["queued_for_outreach", "call_in_progress"]);
const PRESERVED_FINAL_STATUSES = new Set([
  "booked",
  "needs_human_followup",
  "do_not_call",
  "wrong_number"
]);

export interface MarkCallInProgressInput {
  entryId: string;
  personRecordId: string;
  leadId: string;
  callAttempts: number;
  conversationId?: string;
  callStartedAt?: string;
  summary?: string;
}

export interface NormalizedPostCallEvent {
  leadId: string;
  conversationId: string;
  eventType: string;
  outcome: string;
  summary: string;
  doNotCall: boolean;
  humanFollowup: boolean;
  bookedCall: boolean;
  wrongNumber: boolean;
  bookedTimeIso: string;
  twilioCallSid: string;
}

export class CrmService {
  constructor(private readonly attio: AttioClient = getAttioClient()) {}

  async listLeadDeskEntries(limit = 100): Promise<AttioListEntry[]> {
    return this.attio.queryLeadDeskEntries({ limit });
  }

  async findLeadEntryByLeadId(leadId: string): Promise<AttioListEntry | null> {
    return this.attio.findLeadDeskEntryByLeadId(leadId);
  }

  async findLeadById(leadId: string): Promise<AttioListEntry | null> {
    return this.findLeadEntryByLeadId(leadId);
  }

  async getLeadById(leadId: string): Promise<AttioListEntry | null> {
    return this.findLeadEntryByLeadId(leadId);
  }

  async findLead(leadId: string): Promise<AttioListEntry | null> {
    return this.findLeadEntryByLeadId(leadId);
  }

  async getPerson(recordId: string): Promise<AttioRecord> {
    return this.attio.getPersonRecord(recordId);
  }

  async patchLeadEntry(
    entryId: string,
    values: LeadDeskEntryValues
  ): Promise<AttioListEntry> {
    return this.attio.patchLeadDeskEntry(entryId, values);
  }

  async updateLeadEntry(
    leadRef: string | { leadId?: unknown; entryId?: unknown; personRecordId?: unknown },
    values: LeadDeskEntryValues
  ): Promise<AttioListEntry> {
    const directEntryId =
      typeof leadRef === "string" ? leadRef : toStringValue(leadRef.entryId);
    if (directEntryId) {
      return this.patchLeadEntry(directEntryId, values);
    }

    const leadId = typeof leadRef === "string" ? undefined : toStringValue(leadRef.leadId);
    if (leadId) {
      const entry = await this.findLeadEntryByLeadId(leadId);
      const entryId = entry ? getEntryId(entry) : undefined;
      if (entryId) {
        return this.patchLeadEntry(entryId, values);
      }
    }

    throw new Error("Cannot update Attio lead entry without an entry id or lead id.");
  }

  async updateLead(
    leadRef: string | { leadId?: unknown; entryId?: unknown; personRecordId?: unknown },
    values: LeadDeskEntryValues
  ): Promise<AttioListEntry> {
    return this.updateLeadEntry(leadRef, values);
  }

  async updateLeadById(leadId: string, values: LeadDeskEntryValues): Promise<AttioListEntry> {
    return this.updateLeadEntry({ leadId }, values);
  }

  async updatePerson(recordId: string, values: Record<string, unknown>): Promise<AttioRecord> {
    return this.attio.patchPersonRecord(recordId, values as Record<string, string | undefined>);
  }

  async updatePersonRecord(
    recordId: string,
    values: Record<string, unknown>
  ): Promise<AttioRecord> {
    return this.updatePerson(recordId, values);
  }

  async upsertActivity(values: CallActivityValues): Promise<AttioRecord> {
    return this.attio.upsertActivity(values);
  }

  async upsertCallActivity(values: CallActivityValues): Promise<AttioRecord> {
    return this.upsertActivity(values);
  }

  async createOrUpdateCallActivity(values: CallActivityValues): Promise<AttioRecord> {
    return this.upsertActivity(values);
  }

  async upsertMeeting(values: MeetingValues): Promise<AttioRecord> {
    return this.attio.upsertMeeting(values);
  }

  async createOrUpdateMeeting(values: MeetingValues): Promise<AttioRecord> {
    return this.upsertMeeting(values);
  }

  async selectEligibleLead(now = new Date()): Promise<EligibleLeadSelection | null> {
    const entries = await this.listLeadDeskEntries(100);
    return selectEligibleLeadFromEntries(entries, now);
  }

  async findNextEligibleLeadForLaunch(now = new Date()): Promise<Record<string, unknown> | null> {
    const selected = await this.selectEligibleLead(now);
    if (!selected) {
      return null;
    }

    const person = await this.attio.getPersonRecord(selected.personRecordId);
    const context = buildOutboundLeadContext(selected, person);
    const currentAttempts = Math.max(selected.callAttempts - 1, 0);

    return {
      ...selected.rawEntry,
      entryId: selected.entryId,
      personRecordId: selected.personRecordId,
      lead_id: context.leadId,
      leadId: context.leadId,
      first_name: context.firstName,
      firstName: context.firstName,
      last_name: context.lastName,
      lastName: context.lastName,
      phoneNumber: context.phoneNumber,
      email: context.email,
      timezone: context.timezone,
      current_city: context.currentCity,
      current_state: context.currentState,
      job_title: context.jobTitle,
      household_income_band: context.householdIncomeBand,
      liquid_capital_band: context.liquidCapitalBand,
      investment_experience: context.investmentExperience,
      target_markets: context.targetMarkets,
      property_type: context.propertyType,
      timeline: context.timeline,
      notes: context.notes,
      lead_source: selected.leadSource,
      priority: selected.priority,
      owner_name: selected.owner,
      next_call_window_local: selected.nextCallWindowLocal,
      call_attempts: currentAttempts
    };
  }

  async findNextEligibleLead(now = new Date()): Promise<Record<string, unknown> | null> {
    return this.findNextEligibleLeadForLaunch(now);
  }

  async getNextEligibleLead(now = new Date()): Promise<Record<string, unknown> | null> {
    return this.findNextEligibleLeadForLaunch(now);
  }

  async claimNextEligibleLead(now = new Date()): Promise<OutboundLeadContext | null> {
    const selected = await this.selectEligibleLead(now);
    if (!selected) {
      return null;
    }

    const person = await this.attio.getPersonRecord(selected.personRecordId);
    const context = buildOutboundLeadContext(selected, person);

    await this.attio.patchLeadDeskEntry(selected.entryId, {
      lead_status: "calling",
      call_attempts: selected.callAttempts,
      last_call_outcome: "queued_for_outreach",
      last_call_at: selected.lockedAt,
      last_touch_summary: selected.queueSummary
    });

    return context;
  }

  async markCallInProgress(
    input: MarkCallInProgressInput,
    now = new Date()
  ): Promise<CrmActionResult> {
    const callStartedAt = input.callStartedAt || now.toISOString();
    const summary = input.summary || "Outbound call started through the Node backend and ElevenLabs.";
    const conversationId = input.conversationId || "";

    const entryUpdateValues: LeadDeskEntryValues = {
      lead_status: "calling",
      last_call_outcome: "call_in_progress",
      last_call_at: callStartedAt,
      last_touch_summary: summary,
      elevenlabs_conversation_id: conversationId
    };

    const activityValues: CallActivityValues = {
      activity_id: toStableExternalId(
        `CA-${input.leadId}-launch-${conversationId || "pending"}`
      ),
      lead: input.personRecordId,
      lead_id: input.leadId,
      logged_at: callStartedAt,
      channel: "voice",
      attempt_number: input.callAttempts,
      agent_name: "node backend launcher",
      outcome: "call_in_progress",
      disposition: "pending",
      summary: "Outbound call launched through ElevenLabs.",
      next_step: "Wait for live disposition or post-call webhook.",
      crm_updated: true,
      source_platform: "node_backend",
      elevenlabs_conversation_id: conversationId || undefined
    };

    await this.attio.patchLeadDeskEntry(input.entryId, entryUpdateValues);
    await this.attio.upsertActivity(activityValues);

    return {
      statusCode: 200,
      responseBody: { status: "processed" },
      entryId: input.entryId,
      personRecordId: input.personRecordId,
      leadId: input.leadId,
      entryUpdateValues,
      activityValues
    };
  }

  async reserveStrategyCall(
    request: ReserveStrategyCallRequest,
    now = new Date()
  ): Promise<CrmActionResult> {
    if (!request.leadId || !request.slotStartIso || !request.slotToken) {
      return errorResult(400, "lead_id_slot_and_token_required");
    }

    const tokenValidation = validateSlotToken(
      request.leadId,
      request.slotStartIso,
      request.slotToken
    );
    if (!tokenValidation.valid) {
      return errorResult(409, "slot_token_invalid");
    }

    const actionContext = await this.findActionContext(request.leadId);
    if (!actionContext) {
      return errorResult(404, "lead_not_found");
    }

    const source = {
      leadId: request.leadId,
      slotStartIso: request.slotStartIso,
      conversationId: request.conversationId || "",
      timezone: request.timezone || DEFAULT_TIMEZONE,
      owner: request.owner || DEFAULT_ADVISOR_NAME,
      summary: "Booked strategy call from ElevenLabs voice workflow."
    };
    const meetingId = toStableExternalId(`MT-${source.leadId}-${source.slotStartIso}`);
    const activityId = toStableExternalId(
      `CA-${source.leadId}-booked-${source.conversationId || source.slotStartIso}`
    );
    const entryUpdateValues: LeadDeskEntryValues = {
      lead_status: "booked",
      booked_strategy_call: true,
      booked_time_local: source.slotStartIso,
      human_followup_needed: false,
      last_call_outcome: "booked_call",
      last_touch_summary: source.summary
    };
    const meetingValues: MeetingValues = {
      meeting_id: meetingId,
      lead: actionContext.personRecordId,
      lead_id: source.leadId,
      scheduled_at: source.slotStartIso,
      timezone: source.timezone,
      meeting_type: "Investment Strategy Call",
      advisor: source.owner,
      status: "scheduled",
      booking_source: "elevenlabs_voice_agent",
      notes: "Reserved by the Node backend from the ElevenLabs tool call."
    };
    const activityValues: CallActivityValues = {
      activity_id: activityId,
      lead: actionContext.personRecordId,
      lead_id: source.leadId,
      logged_at: now.toISOString(),
      channel: "voice",
      attempt_number: 1,
      agent_name: "node backend reserve strategy call",
      outcome: "booked_call",
      disposition: "qualified",
      summary: source.summary,
      next_step: "Send booking confirmation.",
      crm_updated: true,
      source_platform: "node_backend",
      elevenlabs_conversation_id: source.conversationId || undefined
    };

    await this.attio.patchLeadDeskEntry(actionContext.entryId, entryUpdateValues);
    await this.attio.upsertMeeting(meetingValues);
    await this.attio.upsertActivity(activityValues);

    return {
      statusCode: 200,
      responseBody: {
        status: "confirmed",
        meeting_id: meetingId,
        spoken_confirmation:
          "You're booked for the selected strategy call and will receive confirmation shortly."
      },
      entryId: actionContext.entryId,
      personRecordId: actionContext.personRecordId,
      leadId: source.leadId,
      entryUpdateValues,
      meetingValues,
      activityValues
    };
  }

  async createHumanFollowup(
    request: CreateHumanFollowupRequest,
    now = new Date()
  ): Promise<CrmActionResult> {
    if (!request.leadId) {
      return errorResult(400, "lead_id_required");
    }

    const actionContext = await this.findActionContext(request.leadId);
    if (!actionContext) {
      return errorResult(404, "lead_not_found");
    }

    const source = {
      leadId: request.leadId,
      conversationId: request.conversationId || "",
      reason: request.reason || "requested human callback",
      summary: request.summary || "Human follow-up requested.",
      owner: request.owner || DEFAULT_ADVISOR_NAME,
      preferredWindow: request.preferredWindow || "",
      urgency: request.urgency || "medium"
    };
    const scheduledAt = new Date(now.getTime() + 86_400_000).toISOString();
    const meetingId = toStableExternalId(`MT-${source.leadId}-human-followup`);
    const activityId = toStableExternalId(
      `CA-${source.leadId}-human-followup-${source.conversationId || "manual"}`
    );
    const notes =
      source.summary +
      (source.preferredWindow ? ` Preferred window: ${source.preferredWindow}.` : "") +
      (source.urgency ? ` Urgency: ${source.urgency}.` : "");
    const entryUpdateValues: LeadDeskEntryValues = {
      lead_status: "needs_human_followup",
      human_followup_needed: true,
      last_call_outcome: "requested_human_callback",
      last_touch_summary: source.summary
    };
    const meetingValues: MeetingValues = {
      meeting_id: meetingId,
      lead: actionContext.personRecordId,
      lead_id: source.leadId,
      scheduled_at: scheduledAt,
      timezone: DEFAULT_TIMEZONE,
      meeting_type: "Human Follow-up Call",
      advisor: source.owner,
      status: "pending_confirmation",
      booking_source: "manual_handoff",
      notes
    };
    const activityValues: CallActivityValues = {
      activity_id: activityId,
      lead: actionContext.personRecordId,
      lead_id: source.leadId,
      logged_at: now.toISOString(),
      channel: "task",
      attempt_number: 0,
      agent_name: "node backend human follow-up",
      outcome: "requested_human_callback",
      disposition: "handoff",
      summary: source.summary,
      next_step: source.preferredWindow
        ? `Owner to call lead in ${source.preferredWindow}.`
        : "Owner to call lead in preferred window.",
      crm_updated: true,
      source_platform: "node_backend",
      elevenlabs_conversation_id: source.conversationId || undefined
    };

    await this.attio.patchLeadDeskEntry(actionContext.entryId, entryUpdateValues);
    await this.attio.upsertMeeting(meetingValues);
    await this.attio.upsertActivity(activityValues);

    return {
      statusCode: 200,
      responseBody: {
        status: "queued",
        task_id: `TASK-${now.getTime()}`,
        spoken_confirmation: "A human advisor will follow up with you shortly."
      },
      entryId: actionContext.entryId,
      personRecordId: actionContext.personRecordId,
      leadId: source.leadId,
      entryUpdateValues,
      meetingValues,
      activityValues
    };
  }

  async suppressContact(
    request: SuppressContactRequest,
    now = new Date()
  ): Promise<CrmActionResult> {
    if (!request.leadId) {
      return errorResult(400, "lead_id_required");
    }

    const actionContext = await this.findActionContext(request.leadId);
    if (!actionContext) {
      return errorResult(404, "lead_not_found");
    }

    const source = {
      leadId: request.leadId,
      conversationId: request.conversationId || "",
      suppressReason: request.suppressReason || "do_not_call",
      summary: request.summary || "Lead requested suppression."
    };
    const normalizedReason =
      source.suppressReason === "no_consent" ? "do_not_call" : source.suppressReason;
    const nextStatus: LeadStatus =
      normalizedReason === "wrong_number"
        ? "wrong_number"
        : normalizedReason === "do_not_call"
          ? "do_not_call"
          : "nurture";
    const existingDncStatus =
      toStringValue(readEntryValue(actionContext.entry, "dnc_status")) || "none";
    const activityId = toStableExternalId(
      `CA-${source.leadId}-${normalizedReason}-${source.conversationId || "manual"}`
    );
    const entryUpdateValues: LeadDeskEntryValues = {
      lead_status: nextStatus,
      dnc_status: normalizedReason === "do_not_call" ? "requested" : existingDncStatus,
      human_followup_needed: false,
      last_call_outcome: normalizedReason,
      last_touch_summary: source.summary
    };
    const activityValues: CallActivityValues = {
      activity_id: activityId,
      lead: actionContext.personRecordId,
      lead_id: source.leadId,
      logged_at: now.toISOString(),
      channel: "voice",
      attempt_number: 1,
      agent_name: "node backend suppress contact",
      outcome: normalizedReason,
      disposition: normalizedReason === "wrong_number" ? "data_issue" : "compliance",
      summary: source.summary,
      next_step:
        normalizedReason === "wrong_number"
          ? "Flag record for data cleanup."
          : "No further outreach.",
      crm_updated: true,
      source_platform: "node_backend",
      elevenlabs_conversation_id: source.conversationId || undefined
    };

    await this.attio.patchLeadDeskEntry(actionContext.entryId, entryUpdateValues);
    await this.attio.upsertActivity(activityValues);

    return {
      statusCode: 200,
      responseBody: {
        status: "suppressed",
        spoken_confirmation: "Understood. You will not receive further outreach."
      },
      entryId: actionContext.entryId,
      personRecordId: actionContext.personRecordId,
      leadId: source.leadId,
      entryUpdateValues,
      activityValues
    };
  }

  async captureOutreachDisposition(
    request: CaptureOutreachDispositionRequest,
    now = new Date()
  ): Promise<CrmActionResult> {
    if (!request.leadId) {
      return errorResult(400, "lead_id_required");
    }

    if (!request.conversationId || !request.outcome || !request.summary) {
      return errorResult(400, "conversation_outcome_summary_required");
    }

    const actionContext = await this.findActionContext(request.leadId);
    if (!actionContext) {
      return errorResult(404, "lead_not_found");
    }

    const normalizedOutcome = normalizeCaptureOutcome(request.outcome);
    const source = {
      leadId: request.leadId,
      conversationId: request.conversationId || "",
      outcome: normalizedOutcome,
      qualificationStatus: request.qualificationStatus || "borderline",
      summary: request.summary || "Call disposition captured from ElevenLabs.",
      bookedStrategyCall: Boolean(request.bookedStrategyCall) || normalizedOutcome === "booked_call",
      followupRequested:
        Boolean(request.followupRequested) || normalizedOutcome === "requested_human_callback",
      doNotCall: Boolean(request.doNotCall) || normalizedOutcome === "do_not_call",
      wrongNumber: Boolean(request.wrongNumber) || normalizedOutcome === "wrong_number",
      budgetBand: request.budgetBand || "",
      timeline: request.timeline || "",
      targetMarkets: request.targetMarkets || ""
    };
    const entry = actionContext.entry;
    const currentStatus = toStringValue(readEntryValue(entry, "lead_status")) || "ready_for_call";
    const currentBooked = toBooleanValue(readEntryValue(entry, "booked_strategy_call")) === true;
    const currentFollowup =
      toBooleanValue(readEntryValue(entry, "human_followup_needed")) === true;
    const currentDncStatus = toStringValue(readEntryValue(entry, "dnc_status")) || "none";
    const isBooked = currentBooked || source.bookedStrategyCall;
    const isSuppressed = source.doNotCall;
    const isWrongNumber = source.wrongNumber;
    const needsHumanFollowup = !isBooked && (currentFollowup || source.followupRequested);
    const nextStatus = isSuppressed
      ? "do_not_call"
      : isWrongNumber
        ? "wrong_number"
        : isBooked
          ? "booked"
          : needsHumanFollowup
            ? "needs_human_followup"
            : source.qualificationStatus === "not_qualified" || source.outcome === "not_qualified"
              ? "not_qualified"
              : PRESERVED_FINAL_STATUSES.has(currentStatus)
                ? currentStatus
                : "nurture";
    const activitySuffix = source.conversationId || source.outcome || "final";
    const activityId = toStableExternalId(`CA-${source.leadId}-final-${activitySuffix}`);
    const disposition = isSuppressed
      ? "compliance"
      : isWrongNumber
        ? "data_issue"
        : isBooked
          ? "qualified"
          : needsHumanFollowup
            ? "handoff"
            : source.qualificationStatus === "not_qualified" || source.outcome === "not_qualified"
              ? "not_qualified"
              : "nurture";
    const nextStep = isBooked
      ? "Booked strategy call already recorded."
      : needsHumanFollowup
        ? "Human follow-up queued."
        : isSuppressed
          ? "No further outreach."
          : isWrongNumber
            ? "Flag record for data cleanup."
            : "Keep in nurture queue.";
    const entryUpdateValues: LeadDeskEntryValues = {
      lead_status: nextStatus,
      human_followup_needed: needsHumanFollowup,
      booked_strategy_call: isBooked,
      dnc_status: isSuppressed ? "requested" : currentDncStatus,
      last_call_outcome: source.outcome,
      last_touch_summary: source.summary,
      qualified_budget: source.budgetBand
        ? !source.budgetBand.includes("25k") && !source.budgetBand.includes("49k")
        : undefined,
      elevenlabs_conversation_id:
        source.conversationId ||
        toStringValue(readEntryValue(entry, "elevenlabs_conversation_id")) ||
        ""
    };
    const activityValues: CallActivityValues = {
      activity_id: activityId,
      lead: actionContext.personRecordId,
      lead_id: source.leadId,
      logged_at: now.toISOString(),
      channel: "voice",
      attempt_number: toNumberValue(readEntryValue(entry, "call_attempts")) || 1,
      agent_name: "node backend disposition capture",
      outcome: source.outcome,
      disposition,
      summary: source.summary,
      next_step: nextStep,
      crm_updated: true,
      source_platform: "node_backend",
      elevenlabs_conversation_id: source.conversationId || undefined
    };

    await this.attio.patchLeadDeskEntry(actionContext.entryId, entryUpdateValues);
    await this.attio.upsertActivity(activityValues);

    return {
      statusCode: 200,
      responseBody: { status: "recorded" },
      entryId: actionContext.entryId,
      personRecordId: actionContext.personRecordId,
      leadId: source.leadId,
      entryUpdateValues,
      activityValues
    };
  }

  async reconcileElevenLabsPostCall(
    payload: unknown,
    now = new Date(),
    expectedAgentId = process.env.ELEVENLABS_AGENT_ID || ""
  ): Promise<CrmActionResult> {
    const normalized = normalizeElevenLabsPostCallEvent(payload, expectedAgentId);
    if ("ignored" in normalized) {
      return {
        statusCode: 200,
        responseBody: normalized.reason
          ? { status: "ignored", reason: normalized.reason }
          : { status: "ignored" }
      };
    }

    const actionContext = await this.findActionContext(normalized.leadId);
    if (!actionContext) {
      return {
        statusCode: 200,
        responseBody: { status: "ignored" }
      };
    }

    const entry = actionContext.entry;
    const currentStatus = toStringValue(readEntryValue(entry, "lead_status")) || "ready_for_call";
    const isSuppressed = normalized.doNotCall || normalized.outcome === "do_not_call";
    const isWrongNumber = normalized.wrongNumber || normalized.outcome === "wrong_number";
    const isBooked =
      toBooleanValue(readEntryValue(entry, "booked_strategy_call")) === true ||
      normalized.bookedCall ||
      normalized.outcome === "booked_call";
    const needsHumanFollowup =
      !isBooked &&
      (toBooleanValue(readEntryValue(entry, "human_followup_needed")) === true ||
        normalized.humanFollowup ||
        normalized.outcome === "requested_human_callback");
    const isFailure = normalized.eventType === "call_initiation_failure";
    const nextStatus = isSuppressed
      ? "do_not_call"
      : isWrongNumber
        ? "wrong_number"
        : isBooked
          ? "booked"
          : needsHumanFollowup
            ? "needs_human_followup"
            : currentStatus;
    const activityId = toStableExternalId(
      `CA-${normalized.leadId}-${
        normalized.conversationId || `${normalized.eventType}-${normalized.outcome}`
      }`
    );
    const disposition = isSuppressed
      ? "compliance"
      : isWrongNumber
        ? "data_issue"
        : isBooked
          ? "qualified"
          : needsHumanFollowup
            ? "handoff"
            : isFailure
              ? "pending"
              : "nurture";
    const nextStep = isFailure
      ? "Retry or review failed launch outcome."
      : isBooked
        ? "Booked state confirmed."
        : needsHumanFollowup
          ? "Human follow-up remains required."
          : isSuppressed
            ? "No further outreach."
            : isWrongNumber
              ? "Flag record for data cleanup."
              : "Review if manual disposition is still needed.";
    const entryUpdateValues: LeadDeskEntryValues = {
      lead_status: nextStatus,
      last_call_outcome: normalized.outcome,
      last_touch_summary: normalized.summary,
      dnc_status: isSuppressed
        ? "requested"
        : toStringValue(readEntryValue(entry, "dnc_status")) || "none",
      booked_strategy_call: isBooked,
      booked_time_local:
        normalized.bookedTimeIso ||
        toStringValue(readEntryValue(entry, "booked_time_local")) ||
        "",
      human_followup_needed: needsHumanFollowup,
      elevenlabs_conversation_id:
        normalized.conversationId ||
        toStringValue(readEntryValue(entry, "elevenlabs_conversation_id")) ||
        ""
    };
    const activityValues: CallActivityValues = {
      activity_id: activityId,
      lead: actionContext.personRecordId,
      lead_id: normalized.leadId,
      logged_at: now.toISOString(),
      channel: "voice",
      attempt_number: toNumberValue(readEntryValue(entry, "call_attempts")) || 1,
      agent_name: "node backend post-call reconciliation",
      outcome: normalized.outcome,
      disposition,
      summary: normalized.summary,
      next_step: nextStep,
      crm_updated: true,
      source_platform: "node_backend",
      elevenlabs_conversation_id: normalized.conversationId || undefined,
      twilio_call_sid: normalized.twilioCallSid || undefined
    };

    await this.attio.patchLeadDeskEntry(actionContext.entryId, entryUpdateValues);
    await this.attio.upsertActivity(activityValues);

    return {
      statusCode: 200,
      responseBody: { status: "processed" },
      entryId: actionContext.entryId,
      personRecordId: actionContext.personRecordId,
      leadId: normalized.leadId,
      entryUpdateValues,
      activityValues
    };
  }

  private async findActionContext(
    leadId: string
  ): Promise<{ entry: AttioListEntry; entryId: string; personRecordId: string } | null> {
    const entry = await this.attio.findLeadDeskEntryByLeadId(leadId);
    if (!entry) {
      return null;
    }

    const entryId = getEntryId(entry);
    const personRecordId = entry.parent_record_id;
    if (!entryId || !personRecordId) {
      return null;
    }

    return { entry, entryId, personRecordId };
  }
}

export function selectEligibleLeadFromEntries(
  entries: AttioListEntry[],
  now = new Date()
): EligibleLeadSelection | null {
  const eligible = entries.find(
    (entry) => isEligibleLeadEntry(entry) && Boolean(getEntryId(entry)) && Boolean(entry.parent_record_id)
  );
  if (!eligible) {
    return null;
  }

  const leadId = toStringValue(readEntryValue(eligible, "lead_id"));
  const currentAttempts = toNumberValue(readEntryValue(eligible, "call_attempts")) || 0;

  return {
    entryId: getEntryId(eligible) as string,
    personRecordId: eligible.parent_record_id as string,
    leadId,
    leadSource: toStringValue(readEntryValue(eligible, "lead_source")) || "Unknown source",
    priority: toStringValue(readEntryValue(eligible, "priority")) || "medium",
    owner: toStringValue(readEntryValue(eligible, "owner_name")) || DEFAULT_ADVISOR_NAME,
    nextCallWindowLocal:
      toStringValue(readEntryValue(eligible, "next_call_window_local")) || "",
    callAttempts: currentAttempts + 1,
    lockedAt: now.toISOString(),
    queueSummary: "Queued by the Node backend for ElevenLabs outreach.",
    rawEntry: eligible
  };
}

export function isEligibleLeadEntry(entry: AttioListEntry): boolean {
  const leadStatus = toStringValue(readEntryValue(entry, "lead_status"));
  const lastOutcome = toStringValue(readEntryValue(entry, "last_call_outcome"));
  const optInStatus = toStringValue(readEntryValue(entry, "opt_in_status"));
  const dncStatus = toStringValue(readEntryValue(entry, "dnc_status"));
  const booked = toBooleanValue(readEntryValue(entry, "booked_strategy_call")) === true;
  const humanFollowup = toBooleanValue(readEntryValue(entry, "human_followup_needed")) === true;

  return (
    leadStatus === "ready_for_call" &&
    !QUEUED_OUTCOMES.has(lastOutcome || "") &&
    optInStatus === "seller_specific_written_opt_in" &&
    (dncStatus === "none" || dncStatus === undefined) &&
    !booked &&
    !humanFollowup
  );
}

export function readEntryString(entry: AttioListEntry, slug: string): string | undefined {
  return toStringValue(readEntryValue(entry, slug));
}

export function readEntryNumber(entry: AttioListEntry, slug: string): number | undefined {
  return toNumberValue(readEntryValue(entry, slug));
}

export function readEntryBool(entry: AttioListEntry, slug: string): boolean | undefined {
  return toBooleanValue(readEntryValue(entry, slug));
}

export function buildOutboundLeadContext(
  selected: EligibleLeadSelection,
  person: AttioRecord
): OutboundLeadContext {
  const personContext = buildLeadPersonContext(person);
  const leadId = selected.leadId || personContext.leadId;
  if (!leadId) {
    throw new Error("Cannot build outbound lead context without a lead id.");
  }

  return {
    ...selected,
    leadId,
    firstName: personContext.firstName,
    lastName: personContext.lastName,
    phoneNumber: personContext.phoneNumber,
    email: personContext.email,
    timezone: personContext.timezone,
    currentCity: personContext.currentCity,
    currentState: personContext.currentState,
    jobTitle: personContext.jobTitle,
    householdIncomeBand: personContext.householdIncomeBand,
    liquidCapitalBand: personContext.liquidCapitalBand,
    investmentExperience: personContext.investmentExperience,
    targetMarkets: personContext.targetMarkets,
    propertyType: personContext.propertyType,
    timeline: personContext.timeline,
    notes: personContext.notes
  };
}

export function buildLeadPersonContext(person: AttioRecord): LeadPersonContext {
  const name = readRecordName(person);
  const notes =
    toStringValue(readRecordValue(person, "notes")) ||
    toStringValue(readRecordValue(person, "description")) ||
    "";

  return {
    recordId: person.id?.record_id || "",
    leadId: toStringValue(readRecordValue(person, "lead_id")),
    firstName: name.firstName,
    lastName: name.lastName,
    phoneNumber: toStringValue(readRecordValue(person, "phone_numbers")),
    email: toStringValue(readRecordValue(person, "email_addresses")),
    timezone: toStringValue(readRecordValue(person, "timezone")) || DEFAULT_TIMEZONE,
    currentCity: toStringValue(readRecordValue(person, "current_city")) || "",
    currentState: toStringValue(readRecordValue(person, "current_state")) || "",
    jobTitle: toStringValue(readRecordValue(person, "job_title")) || "",
    householdIncomeBand: toStringValue(readRecordValue(person, "household_income_band")) || "",
    liquidCapitalBand: toStringValue(readRecordValue(person, "liquid_capital_band")) || "",
    investmentExperience: toStringValue(readRecordValue(person, "investment_experience")) || "",
    targetMarkets: toStringValue(readRecordValue(person, "target_markets")) || "",
    propertyType: toStringValue(readRecordValue(person, "property_type")) || "",
    timeline: toStringValue(readRecordValue(person, "timeline")) || "",
    notes
  };
}

export function normalizeCaptureOutcome(outcome: string | undefined): string {
  if (outcome === "human_followup") {
    return "requested_human_callback";
  }

  if (outcome === "follow_up_later") {
    return "nurture";
  }

  if (outcome === "not_qualified_budget") {
    return "not_qualified";
  }

  return outcome || "nurture";
}

export function normalizeElevenLabsPostCallEvent(
  payload: unknown,
  expectedAgentId = ""
): NormalizedPostCallEvent | { ignored: true; reason?: string } {
  const body = coerceWebhookPayload(payload);
  const event = isRecord(body.data) ? (body.data as ElevenLabsPostCallEvent["data"]) : {};

  if (
    typeof event?.agent_id === "string" &&
    expectedAgentId &&
    event.agent_id !== expectedAgentId
  ) {
    return { ignored: true, reason: "agent_mismatch" };
  }

  const dynamicVariables = isRecord(event?.conversation_initiation_client_data)
    ? event.conversation_initiation_client_data.dynamic_variables || {}
    : {};
  const leadId =
    toStringValue(dynamicVariables.secret__lead_id) ||
    toStringValue(dynamicVariables.lead_id) ||
    "";
  if (!leadId) {
    return { ignored: true };
  }

  const callResults =
    event?.analysis && isRecord(event.analysis.data_collection_results)
      ? event.analysis.data_collection_results
      : {};
  const eventType = toStringValue(body.type) || "unknown";
  const metadataBody = isRecord(event?.metadata?.body) ? event.metadata.body : {};
  const failureReason =
    toStringValue(event?.failure_reason) ||
    toStringValue(metadataBody.CallStatus) ||
    toStringValue(metadataBody.CallSid) ||
    "";
  const crmOutcome = collectionValue(callResults, ["crm_outcome", "crmOutcome"]);
  const normalizedOutcome = crmOutcome
    ? crmOutcome
    : eventType === "call_initiation_failure"
      ? failureReason || "call_initiation_failure"
      : eventType;
  const mappedOutcome = normalizeCaptureOutcome(normalizedOutcome);

  return {
    leadId,
    conversationId: toStringValue(event?.conversation_id) || "",
    eventType,
    outcome: mappedOutcome,
    summary:
      toStringValue(event?.analysis?.transcript_summary) ||
      (event?.failure_reason ? "Call failed before conversation." : "Post-call webhook received."),
    doNotCall: collectionBoolean(callResults, ["do_not_call_requested", "doNotCallRequested"]),
    humanFollowup: collectionBoolean(callResults, [
      "human_followup_needed",
      "humanFollowupNeeded"
    ]),
    bookedCall: collectionBoolean(callResults, ["booked_strategy_call", "bookedStrategyCall"]),
    wrongNumber: collectionBoolean(callResults, ["wrong_number", "wrongNumber"]),
    bookedTimeIso: collectionValue(callResults, ["booked_time_iso", "bookedTimeIso"]),
    twilioCallSid:
      toStringValue(metadataBody.CallSid) ||
      toStringValue(metadataBody.call_sid) ||
      toStringValue(event?.metadata?.twilio_call_sid) ||
      ""
  };
}

export function toStableExternalId(value: string): string {
  return value.replace(/[^A-Za-z0-9-]/g, "").slice(0, 80);
}

export const sanitizeStableId = toStableExternalId;

function errorResult(statusCode: number, message: string): CrmActionResult {
  return {
    statusCode,
    responseBody: {
      status: "error",
      message
    }
  };
}

function collectionValue(
  values: Record<string, unknown>,
  keys: string[] | string,
  fallback = ""
): string {
  for (const key of Array.isArray(keys) ? keys : [keys]) {
    const result = values[key];
    if (isRecord(result) && Object.prototype.hasOwnProperty.call(result, "value")) {
      return toStringValue(result.value) || fallback;
    }

    const value = toStringValue(result);
    if (value !== undefined) {
      return value;
    }
  }

  return fallback;
}

function collectionBoolean(values: Record<string, unknown>, keys: string[] | string): boolean {
  for (const key of Array.isArray(keys) ? keys : [keys]) {
    const result = values[key];
    const value = isRecord(result) && Object.prototype.hasOwnProperty.call(result, "value")
      ? result.value
      : result;

    if (value === true || value === "true") {
      return true;
    }
  }

  return false;
}

function coerceWebhookPayload(payload: unknown): Record<string, unknown> {
  if (typeof payload === "string") {
    try {
      const parsed: unknown = JSON.parse(payload);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  if (Buffer.isBuffer(payload)) {
    return coerceWebhookPayload(payload.toString("utf8"));
  }

  return isRecord(payload) ? payload : {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
