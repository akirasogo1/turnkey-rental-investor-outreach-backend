# Turnkey Rental Investor Outreach Backend

Redacted showcase repository for an AI voice-agent workflow built for a turnkey rental advisory firm.

The system calls opted-in investor leads, qualifies intent and readiness, books strategy calls when appropriate, handles opt-outs or wrong numbers, and writes structured outcomes back to Attio through a custom Node.js backend.

## Stack

- ElevenLabs Conversational AI for the outbound voice agent
- Twilio as the phone-number and telephony layer
- Attio as the CRM and lead desk
- Node.js, Express, and TypeScript for backend workflow logic
- Cloudflare Tunnel or a deployed HTTPS host for public webhook ingress

## What This Repo Shows

- Backend route structure for tool calls, launch logic, and post-call webhooks
- Attio integration patterns for lead updates, activities, and meeting records
- ElevenLabs agent prompt, tool config examples, and dynamic-variable schema
- Verification scripts for health checks, tool smoke tests, and config inspection
- CRM schema notes and operational workflow documentation

Sensitive values, client data, tokens, live endpoint URLs, webhook IDs, and phone identifiers have been removed or replaced with placeholders.

## Workflow

```txt
Attio lead desk
  -> Node.js launch route
    -> ElevenLabs outbound call over Twilio
      -> ElevenLabs server tools
        -> Node.js backend
          -> Attio status, activity, meeting, suppression, or follow-up update
      -> ElevenLabs post-call webhook
        -> Node.js reconciliation
          -> Attio final disposition
```

## Backend Routes

```txt
GET  /health
POST /api/launch/next-lead
POST /api/tools/check-booking-slots
POST /api/tools/reserve-strategy-call
POST /api/tools/create-human-followup
POST /api/tools/suppress-contact
POST /api/tools/capture-outreach-disposition
POST /api/webhooks/elevenlabs/post-call
```

## Local Setup

```bash
cd backend
npm install
cp .env.example .env.local
npm run dev
```

The backend defaults to `http://127.0.0.1:4330`.

## Verification

```bash
cd backend
npm run check
npm run build
npm run verify
npm run smoke:tools -- --dry-run
```

Live CRM and voice tests require real Attio, ElevenLabs, Twilio, and public backend URL configuration.

## Redaction Notes

- Tool URLs use `<BACKEND_BASE_URL>`.
- Tool shared secret values use `<BACKEND_TOOL_SHARED_SECRET>`.
- ElevenLabs platform IDs use placeholder strings.
- Example emails and phone numbers are synthetic.
- No `.env.local`, runtime tunnel state, generated build output, or CRM seed data is included.
