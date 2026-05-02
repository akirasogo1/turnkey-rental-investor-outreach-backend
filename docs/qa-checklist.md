# QA Checklist

## Fictional CRM Data

- Mark the base clearly as `Simulated Demo Data`.
- Use synthetic names, `example.com` emails, and non-live phone numbers in the visible CRM.
- Keep the fields that make the workflow feel real:
  - lead source
  - consent timestamp
  - status
  - last touch
  - next step
  - budget band
  - timeline
  - market
  - owner
  - DNC
- For any live call test, use one separate sandbox lead row with your own number or a verified test number.

## Outbound Demo Call Flow

- Open with identity and reason for calling immediately.
- Disclose AI use early on any real call.
- Keep qualification tight:
  - motivation
  - budget or liquidity band
  - timeline
  - preferred markets
  - financing readiness
  - decision-maker status
- Keep the end states limited:
  - booked
  - human follow-up
  - nurture
  - do not call or not qualified
- Keep voicemail behavior short and non-pushy.

## Handoff And Booking

- Trigger human handoff for:
  - financing edge cases
  - exact return questions
  - legal or tax questions
  - obvious confusion
  - strong preference for a human now
- Write a clean summary back to Attio after every call.
- Confirm timezone before proposing any meeting time.
- When a call is booked, create the meeting and send confirmation immediately.
- If a lead is not booked, create a concrete next step instead of a vague reminder.

## QA That Makes It Feel Production-Grade

- Test at least these paths:
  - ideal lead
  - busy lead
  - skeptical lead
  - voicemail
  - wrong number
  - do not call request
  - low-budget lead
  - wants human now
- Review each path for:
  - stayed on script
  - captured the right data
  - ended in the right CRM status
- Ensure the CRM still updates even when booking fails.
- Standardize disposition labels.
- Keep one visible call log or activity feed in the demo.

## Privacy-Safe Storytelling

- Say plainly that the CRM is reconstructed with fictional data because the client would not share private records.
- Do not show real names, real transcripts, real recordings, or real CRM screenshots from a client.
- Do not invent testimonials or claim real outcomes you cannot support.
- Avoid risky claims like:
  - guaranteed returns
  - financing approval for everyone
  - nationality or residency promises
- If you show metrics, label them as sample or illustrative demo metrics.

## Minimum Compliance Bar

- Store consent source and timestamp in the CRM.
- Respect DNC everywhere:
  - CRM
  - call flow
  - future automations
- Do not place real outbound AI sales calls without the right consent review.
- If calls are recorded, confirm recording-consent rules for the relevant states.
- Keep the demo framed as consult booking, not investment advice.
