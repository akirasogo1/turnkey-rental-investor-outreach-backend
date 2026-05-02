import type {
  BookingSlot,
  CheckBookingSlotsRequest,
  CheckBookingSlotsResponse
} from "../types/domain.js";

export const DEFAULT_TIMEZONE = "America/Los_Angeles";
export const DEFAULT_ADVISOR_NAME = "Avery Cole";

export interface SlotTokenValidationResult {
  valid: boolean;
  expectedToken: string;
  receivedToken?: string;
}

export class AvailabilityService {
  async listStrategyCallSlots(
    request: CheckBookingSlotsRequest & { maxSlots?: number } = {}
  ): Promise<CheckBookingSlotsResponse> {
    return getAvailableBookingSlots(request);
  }

  async getStrategyCallSlots(
    request: CheckBookingSlotsRequest & { maxSlots?: number } = {}
  ): Promise<CheckBookingSlotsResponse> {
    return this.listStrategyCallSlots(request);
  }

  async getAvailableStrategyCallSlots(
    request: CheckBookingSlotsRequest & { maxSlots?: number } = {}
  ): Promise<CheckBookingSlotsResponse> {
    return this.listStrategyCallSlots(request);
  }

  async verifyStrategyCallSlotToken(input: {
    leadId: string;
    slotStartIso: string;
    slotToken?: string;
  }): Promise<boolean> {
    return validateSlotToken(input.leadId, input.slotStartIso, input.slotToken).valid;
  }

  async verifySlotToken(input: {
    leadId: string;
    slotStartIso: string;
    slotToken?: string;
  }): Promise<boolean> {
    return this.verifyStrategyCallSlotToken(input);
  }

  async reserveStrategyCall(): Promise<Record<string, never>> {
    return {};
  }

  async reserveSlot(): Promise<Record<string, never>> {
    return {};
  }

  async createStrategyCallReservation(): Promise<Record<string, never>> {
    return {};
  }
}

export function getAvailableBookingSlots(
  request: CheckBookingSlotsRequest = {},
  now = new Date()
): CheckBookingSlotsResponse {
  const timezone = request.timezone || DEFAULT_TIMEZONE;
  const owner = request.owner || DEFAULT_ADVISOR_NAME;
  const leadId = request.leadId || "unknown";
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "long",
    hour: "numeric",
    minute: "2-digit"
  });

  const slotOne = new Date(now.getTime() + 86_400_000);
  slotOne.setUTCHours(23, 0, 0, 0);

  const slotTwo = new Date(now.getTime() + 2 * 86_400_000);
  slotTwo.setUTCHours(18, 30, 0, 0);

  return {
    status: "success",
    advisor_name: owner,
    timezone,
    available_slots: [
      toBookingSlot(slotOne, leadId, formatter),
      toBookingSlot(slotTwo, leadId, formatter)
    ]
  };
}

export function generateSlotToken(leadId: string, slotStartIso: string): string {
  return `slot:${leadId || "unknown"}:${slotStartIso}`;
}

export function validateSlotToken(
  leadId: string,
  slotStartIso: string,
  slotToken: string | undefined
): SlotTokenValidationResult {
  const expectedToken = generateSlotToken(leadId, slotStartIso);

  return {
    valid: slotToken === expectedToken,
    expectedToken,
    receivedToken: slotToken
  };
}

export function parseSlotToken(
  slotToken: string
): { leadId: string; slotStartIso: string } | null {
  if (!slotToken.startsWith("slot:")) {
    return null;
  }

  const remainder = slotToken.slice("slot:".length);
  const separatorIndex = remainder.indexOf(":");
  if (separatorIndex === -1) {
    return null;
  }

  return {
    leadId: remainder.slice(0, separatorIndex),
    slotStartIso: remainder.slice(separatorIndex + 1)
  };
}

function toBookingSlot(
  slotStart: Date,
  leadId: string,
  formatter: Intl.DateTimeFormat
): BookingSlot {
  const slotStartIso = slotStart.toISOString();

  return {
    slot_start_iso: slotStartIso,
    slot_token: generateSlotToken(leadId, slotStartIso),
    spoken_label: formatter.format(slotStart)
  };
}
