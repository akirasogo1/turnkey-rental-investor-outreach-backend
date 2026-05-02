import { AppError } from "../lib/errors.js";
import type {
  CaptureOutreachDispositionRequest,
  CheckBookingSlotsRequest,
  CreateHumanFollowupRequest,
  CrmActionResult,
  ReserveStrategyCallRequest,
  SuppressContactRequest
} from "../types/domain.js";
import { getAvailableBookingSlots } from "./availability.js";
import { CrmService, normalizeCaptureOutcome } from "./crm.js";

export class ToolWorkflowService {
  constructor(private readonly crm = new CrmService()) {}

  checkBookingSlots(body: CheckBookingSlotsRequest) {
    return getAvailableBookingSlots(body);
  }

  async reserveStrategyCall(body: ReserveStrategyCallRequest) {
    return unwrapCrmAction(await this.crm.reserveStrategyCall(body));
  }

  async createHumanFollowup(body: CreateHumanFollowupRequest) {
    return unwrapCrmAction(await this.crm.createHumanFollowup(body));
  }

  async suppressContact(body: SuppressContactRequest) {
    return unwrapCrmAction(await this.crm.suppressContact(body));
  }

  async captureOutreachDisposition(body: CaptureOutreachDispositionRequest) {
    return unwrapCrmAction(await this.crm.captureOutreachDisposition(body));
  }
}

export function normalizeOutcome(outcome: string): string {
  return normalizeCaptureOutcome(outcome);
}

function unwrapCrmAction(result: CrmActionResult) {
  if (result.statusCode >= 400) {
    throw new AppError(String(result.responseBody.message || "workflow_failed"), result.statusCode, result.responseBody);
  }

  return result.responseBody;
}
