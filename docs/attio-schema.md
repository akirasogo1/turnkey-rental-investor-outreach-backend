# Attio CRM Spec: Turnkey Rental Lead Desk

This system uses `Attio` as the CRM layer for the outreach workflow.

- niche: turnkey single-family rental acquisition firms
- audience: remote high-income professionals buying their first 1-2 out-of-state rentals
- stack around it: `Attio + Node.js + ElevenLabs + Twilio`
- operating story: lead enters CRM -> Node backend triggers AI call -> ElevenLabs qualifies -> Attio updates -> consult booked or human handoff created

## Live CRM Structure

The live Attio workspace uses:

1. `people` as the lead profile object
2. `turnkey_rental_lead_desk` as the operating lead list
3. `turnkey_call_activities` as the call and task audit object
4. `turnkey_meetings` as the booking and handoff object

This split is intentional:

- `people` stores durable lead profile data
- the list entry stores operational pipeline state
- custom objects store event history and scheduled outcomes

## Person Attributes

The bootstrap script ensures these custom `people` attributes exist:

- `lead_id`
- `current_city`
- `current_state`
- `timezone`
- `company_type`
- `household_income_band`
- `liquid_capital_band`
- `investment_experience`
- `target_markets`
- `property_type`
- `timeline`
- `notes`

Use the native Attio `name`, `email_addresses`, `phone_numbers`, `job_title`, and `description` fields alongside those custom fields.

## Lead Desk List

List slug: `turnkey_rental_lead_desk`

Each list entry belongs to a person record and carries the workflow state.

### Entry attributes

- `lead_id`
- `lead_created_at`
- `lead_source`
- `opt_in_status`
- `opt_in_timestamp`
- `priority`
- `owner_name`
- `lead_status`
- `last_touch_summary`
- `next_call_window_local`
- `call_attempts`
- `last_call_at`
- `last_call_outcome`
- `interest_level`
- `qualified_budget`
- `booked_strategy_call`
- `booked_time_local`
- `human_followup_needed`
- `dnc_status`
- `elevenlabs_conversation_id`

### Status model

The backend workflows use these list-level states:

- `ready_for_call`
- `calling`
- `booked`
- `nurture`
- `needs_human_followup`
- `not_qualified`
- `wrong_number`
- `do_not_call`

### Eligibility rules

The outbound launcher only selects leads where:

- `lead_status = ready_for_call`
- `opt_in_status = seller_specific_written_opt_in`
- `dnc_status` is empty or `none`
- `booked_strategy_call != true`
- `human_followup_needed != true`

## Call Activity Object

Object slug: `turnkey_call_activities`

This is the audit trail for launches, bookings, suppressions, and final dispositions.

### Attributes

- unique `activity_id`
- record-reference `lead`
- `lead_id`
- `logged_at`
- `channel`
- `attempt_number`
- `agent_name`
- `outcome`
- `disposition`
- `summary`
- `next_step`
- `crm_updated`
- `source_platform`
- `elevenlabs_conversation_id`
- `twilio_call_sid`

### Typical dispositions

- `qualified`
- `handoff`
- `nurture`
- `not_qualified`
- `data_issue`
- `compliance`
- `pending`

## Meetings Object

Object slug: `turnkey_meetings`

This stores booked consults and handoff callbacks.

### Attributes

- unique `meeting_id`
- record-reference `lead`
- `lead_id`
- `scheduled_at`
- `timezone`
- `meeting_type`
- `advisor`
- `status`
- `booking_source`
- `notes`

### Current meeting sources

- `elevenlabs_voice_agent`
- `manual_handoff`

## CRM Write Rules

### When a booking is made

`reserve-strategy-call` writes:

- list entry `lead_status = booked`
- `booked_strategy_call = true`
- `booked_time_local`
- `human_followup_needed = false`
- `last_call_outcome = booked_call`
- a `turnkey_meetings` record
- a `turnkey_call_activities` record

### When a human follow-up is needed

`create-human-followup` writes:

- list entry `lead_status = needs_human_followup`
- `human_followup_needed = true`
- `last_call_outcome = requested_human_callback`
- a `turnkey_meetings` callback-style record
- a `turnkey_call_activities` record

### When the lead opts out or is a wrong number

`suppress-contact` writes:

- `do_not_call` plus `dnc_status = requested` for real suppression
- `wrong_number` without forcing DNC for data-quality cases
- a compliance or data-issue activity record

### When no booking happened

`capture-outreach-disposition` and `elevenlabs-post-call-reconciliation` preserve booked, handoff, and suppression states instead of downgrading them later.

That means:

- already booked leads stay booked
- already handed-off leads stay in handoff
- suppressed leads stay suppressed
- only unresolved leads fall through to `nurture` or `not_qualified`

## Bootstrap

The production workspace was configured with the object and list structure described above. Public seed data is intentionally omitted from this showcase repo.

## Validation

To validate that a configured Attio workspace still matches the workflow contract, run the private workspace validator from the implementation repo.
