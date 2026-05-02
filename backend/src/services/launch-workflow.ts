import {
  ElevenLabsClient,
  getConversationId
} from "../integrations/elevenlabs.js";
import { CrmService } from "./crm.js";

export interface LaunchNextLeadResult {
  status: "launched" | "empty";
  launched: boolean;
  lead_id?: string;
  conversation_id?: string;
  call_attempts?: number;
}

export class LaunchWorkflowService {
  constructor(
    private readonly crm = new CrmService(),
    private readonly elevenLabs = new ElevenLabsClient()
  ) {}

  async launchNextLead(): Promise<LaunchNextLeadResult> {
    const context = await this.crm.claimNextEligibleLead();
    if (!context) {
      return {
        status: "empty",
        launched: false
      };
    }

    const response = await this.elevenLabs.launchOutboundCall(context);
    const conversationId = getConversationId(response);

    await this.crm.markCallInProgress({
      entryId: context.entryId,
      personRecordId: context.personRecordId,
      leadId: context.leadId,
      callAttempts: context.callAttempts,
      conversationId,
      summary: "Outbound call started through backend and ElevenLabs."
    });

    return {
      status: "launched",
      launched: true,
      lead_id: context.leadId,
      conversation_id: conversationId,
      call_attempts: context.callAttempts
    };
  }
}
