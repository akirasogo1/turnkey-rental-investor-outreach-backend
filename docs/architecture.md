# System Architecture

```mermaid
flowchart TD
    A["Attio Lead Desk<br/>ready_for_call leads"] --> B["Node.js Backend<br/>POST /api/launch/next-lead"]
    B --> C{"Lead eligible?"}
    C -- "No" --> C1["Return empty queue response"]
    C -- "Yes" --> D["Claim lead<br/>status = calling<br/>attempts +1"]
    D --> E["Build ElevenLabs dynamic variables<br/>lead id, contact, timezone,<br/>capital band, timeline, source"]
    E --> F["ElevenLabs outbound call<br/>over Twilio phone number"]

    F --> G["AI qualification conversation<br/>intent, budget, timeline,<br/>target markets, human-advisor fit"]

    G --> H{"Conversation outcome"}

    H -- "Qualified and ready" --> I["Tool: check-booking-slots<br/>POST /api/tools/check-booking-slots"]
    I --> J["Backend returns two spoken slots<br/>with signed slot tokens"]
    J --> K["Tool: reserve-strategy-call<br/>POST /api/tools/reserve-strategy-call"]
    K --> L["Validate slot token"]
    L --> M["Attio update<br/>lead_status = booked<br/>booked_strategy_call = true"]
    M --> N["Create Attio meeting record<br/>booking_source = elevenlabs_voice_agent"]
    N --> O["Create Attio call activity<br/>outcome = booked_call"]

    H -- "Interested but needs human" --> P["Tool: create-human-followup<br/>POST /api/tools/create-human-followup"]
    P --> Q["Attio update<br/>lead_status = needs_human_followup<br/>human_followup_needed = true"]
    Q --> R["Create callback/handoff meeting<br/>and activity summary"]

    H -- "Opt-out, no consent, wrong number" --> S["Tool: suppress-contact<br/>POST /api/tools/suppress-contact"]
    S --> T["Attio update<br/>lead_status = do_not_call or wrong_number<br/>dnc_status updated where needed"]
    T --> U["Create compliance or data-quality activity"]

    H -- "No state-changing tool used" --> V["Tool: capture-outreach-disposition<br/>POST /api/tools/capture-outreach-disposition"]
    V --> W["Attio update<br/>nurture, not_qualified,<br/>or preserve existing final state"]
    W --> X["Create final disposition activity"]

    F --> Y["ElevenLabs post-call webhook<br/>POST /api/webhooks/elevenlabs/post-call"]
    Y --> Z["Verify HMAC signature<br/>and normalize payload"]
    Z --> AA{"Lead found and event relevant?"}
    AA -- "No" --> AB["Ignore safely<br/>HTTP 200"]
    AA -- "Yes" --> AC["Reconcile final state idempotently<br/>preserve booked, handoff,<br/>suppression states"]
    AC --> AD["Upsert Attio activity<br/>with conversation id"]

    B -. "Shared secret" .-> AUTH["Backend tool auth<br/>X-Backend-Shared-Secret"]
    Y -. "HMAC" .-> WH["Webhook auth<br/>ElevenLabs-Signature"]
```

## Outcome Routing

| Outcome | Backend route | CRM result |
| --- | --- | --- |
| Strategy call booked | `/api/tools/reserve-strategy-call` | Lead marked `booked`, meeting created, activity logged |
| Human advisor needed | `/api/tools/create-human-followup` | Lead marked `needs_human_followup`, callback context created |
| Opt-out or wrong number | `/api/tools/suppress-contact` | Lead suppressed or flagged for data cleanup |
| Nurture or not qualified | `/api/tools/capture-outreach-disposition` | Final disposition stored without overwriting booked/suppressed states |
| Post-call event | `/api/webhooks/elevenlabs/post-call` | Idempotent reconciliation from ElevenLabs analysis |
