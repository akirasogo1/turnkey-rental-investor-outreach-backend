import { env } from "../config/env.js";
import type { ElevenLabsPostCallEvent } from "../types/domain.js";
import {
  CrmService,
  readEntryBool,
  readEntryNumber,
  readEntryString,
  sanitizeStableId
} from "./crm.js";
import { normalizeOutcome } from "./tool-workflows.js";

export class PostCallReconciliationService {
  constructor(private readonly crm = new CrmService()) {}

  async process(eventBody: ElevenLabsPostCallEvent) {
    const event = eventBody.data || {};
    if (event.agent_id && env.ELEVENLABS_AGENT_ID && event.agent_id !== env.ELEVENLABS_AGENT_ID) {
      return { status: "ignored", reason: "agent_mismatch" };
    }

    const dynamicVariables =
      event.conversation_initiation_client_data?.dynamic_variables || {};
    const leadId = stringValue(
      dynamicVariables.secret__lead_id || dynamicVariables.lead_id
    );
    if (!leadId) {
      return { status: "ignored" };
    }

    const callResult = event.analysis?.data_collection_results || {};
    const eventType = eventBody.type || "unknown";
    const failureReason =
      stringValue(event.failure_reason) ||
      stringValue(event.metadata?.body?.CallStatus) ||
      stringValue(event.metadata?.body?.CallSid) ||
      "";
    const collectedOutcome = collectionValue(callResult, ["crm_outcome", "crmOutcome"]);
    const rawOutcome =
      collectedOutcome ||
      (eventType === "call_initiation_failure"
        ? failureReason || "call_initiation_failure"
        : eventType);
    const outcome = normalizeOutcome(rawOutcome);
    const conversationId = event.conversation_id || "";
    const summary =
      event.analysis?.transcript_summary ||
      (event.failure_reason ? "Call failed before conversation." : "Post-call webhook received.");
    const doNotCall = collectionBoolean(callResult, [
      "do_not_call_requested",
      "doNotCallRequested"
    ]);
    const humanFollowup = collectionBoolean(callResult, [
      "human_followup_needed",
      "humanFollowupNeeded"
    ]);
    const bookedCall = collectionBoolean(callResult, [
      "booked_strategy_call",
      "bookedStrategyCall"
    ]);
    const wrongNumber = collectionBoolean(callResult, ["wrong_number", "wrongNumber"]);
    const bookedTimeIso = collectionValue(callResult, ["booked_time_iso", "bookedTimeIso"]);
    const twilioCallSid =
      stringValue(event.metadata?.body?.CallSid) ||
      stringValue(event.metadata?.body?.call_sid) ||
      stringValue(event.metadata?.twilio_call_sid) ||
      "";

    const entry = await this.crm.findLeadEntryByLeadId(leadId);
    if (!entry) {
      return { status: "ignored" };
    }
    const entryId = entry.id?.entry_id || entry.entry_id;
    const personRecordId = entry.parent_record_id;
    if (!entryId || !personRecordId) {
      return { status: "ignored" };
    }

    const currentStatus = readEntryString(entry, "lead_status") || "ready_for_call";
    const isSuppressed = doNotCall || outcome === "do_not_call";
    const isWrongNumber = wrongNumber || outcome === "wrong_number";
    const isBooked = readEntryBool(entry, "booked_strategy_call") === true || bookedCall || outcome === "booked_call";
    const needsHumanFollowup =
      !isBooked &&
      (readEntryBool(entry, "human_followup_needed") === true ||
        humanFollowup ||
        outcome === "requested_human_callback");
    const isFailure = eventType === "call_initiation_failure";
    const nextStatus = isSuppressed
      ? "do_not_call"
      : isWrongNumber
        ? "wrong_number"
        : isBooked
          ? "booked"
          : needsHumanFollowup
            ? "needs_human_followup"
            : currentStatus;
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

    await this.crm.patchLeadEntry(entryId, {
      lead_status: nextStatus,
      last_call_outcome: outcome,
      last_touch_summary: summary,
      dnc_status: isSuppressed ? "requested" : readEntryString(entry, "dnc_status") || "none",
      booked_strategy_call: isBooked,
      booked_time_local: bookedTimeIso || readEntryString(entry, "booked_time_local") || "",
      human_followup_needed: needsHumanFollowup,
      elevenlabs_conversation_id:
        conversationId || readEntryString(entry, "elevenlabs_conversation_id") || ""
    });
    await this.crm.upsertActivity({
      activity_id: sanitizeStableId(
        `CA-${leadId}-${conversationId || `${eventType}-${outcome}`}`
      ),
      lead: personRecordId,
      lead_id: leadId,
      logged_at: new Date().toISOString(),
      channel: "voice",
      attempt_number: readEntryNumber(entry, "call_attempts") || 1,
      agent_name: "node post-call reconciliation",
      outcome,
      disposition,
      summary,
      next_step: nextStep,
      crm_updated: true,
      source_platform: "node_backend",
      elevenlabs_conversation_id: conversationId || undefined,
      twilio_call_sid: twilioCallSid || undefined
    });

    return { status: "processed" };
  }
}

function collectionValue(source: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = source[key];
    if (value && typeof value === "object" && "value" in value) {
      return stringValue((value as { value?: unknown }).value);
    }
    const primitive = stringValue(value);
    if (primitive) {
      return primitive;
    }
  }

  return "";
}

function collectionBoolean(source: Record<string, unknown>, keys: string[]): boolean {
  const value = collectionValue(source, keys);
  return value === "true" || value === "1";
}

function stringValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}
