# Turnkey Rental Agent Backend

Node.js backend for the turnkey rental investor outreach workflow.

It keeps the HIPAA Google Calendar repo's backend shape: small listener, typed env, route modules, service-layer workflow logic, and isolated external API clients. This build is not HIPAA-specific.

## What It Runs

- Attio CRM lead selection, updates, meetings, and call activities
- ElevenLabs outbound call launch
- ElevenLabs server-tool endpoints
- ElevenLabs post-call reconciliation webhook
- Compatibility aliases for legacy webhook paths during migration

## Setup

```bash
cd backend
npm install
cp .env.example .env.local
npm run dev
```

The backend defaults to `http://127.0.0.1:4330`.

## Environment Loading

Environment variables are loaded in this order:

1. Repo root `.env.local`
2. Backend `.env.local`

Values in `backend/.env.local` override values from the project root file.

## Routes

- `GET /healthz`
- `POST /api/launch/next-lead`
- `POST /api/tools/check-booking-slots`
- `POST /api/tools/reserve-strategy-call`
- `POST /api/tools/create-human-followup`
- `POST /api/tools/suppress-contact`
- `POST /api/tools/capture-outreach-disposition`
- `POST /api/webhooks/elevenlabs/post-call`

All tool routes also exist under `/webhook/turnkey-demo/*` for migration compatibility.

## Verification

```bash
npm run check
npm run verify
npm run smoke:tools
```

Use `npm run sync:elevenlabs-tools -- --push` after setting `BACKEND_PUBLIC_BASE_URL` to point the live ElevenLabs tool configs at this backend.
