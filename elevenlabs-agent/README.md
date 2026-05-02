# ElevenLabs Agent Config

This folder contains redacted configuration for the turnkey rental investor outreach agent.

## Included

- `agent_configs/Turnkey-Rental-Outreach-Qualifier.json`: agent settings, first message, prompt, guardrails, and tool references
- `prompts/system-prompt.md`: readable prompt source
- `prompts/first-message.txt`: opening message template
- `tool_configs/*.json`: backend tool definitions
- `dynamic-variables.schema.json`: variables passed from the CRM/backend into the agent
- `qualification-rubric.md`: fit, borderline, not-qualified, and suppression logic
- `objection-playbook.md`: response guidance for common investor objections

## Backend Tools

The agent uses five server tools:

- `check-booking-slots`
- `reserve-strategy-call`
- `create-human-followup`
- `suppress-contact`
- `capture-outreach-disposition`

Each tool points to a placeholder backend URL and uses `X-Backend-Shared-Secret` for request authentication.

## Redaction

Live tool IDs, webhook IDs, endpoint URLs, secrets, and client data have been replaced with placeholders.
