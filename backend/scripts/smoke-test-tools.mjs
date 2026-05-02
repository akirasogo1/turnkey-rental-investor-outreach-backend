import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, "..");
const demoDir = path.resolve(backendDir, "..");
const voiceAgentsRoot = path.resolve(backendDir, "../../..");

const tools = {
  "check-booking-slots": {
    path: "/api/tools/check-booking-slots",
    payload: {
      leadId: "TR-SMOKE-1001",
      timezone: "America/Los_Angeles",
      preferredWindow: "Weekday afternoon",
      owner: "Avery Cole",
      email: "lead.com",
      phoneNumber: "+15550100",
    },
  },
  "reserve-strategy-call": {
    path: "/api/tools/reserve-strategy-call",
    payload: {
      leadId: "TR-SMOKE-1001",
      slotStartIso: "2026-04-24T16:00:00-07:00",
      slotToken: "slot:TR-SMOKE-1001:2026-04-24T16:00:00-07:00",
      conversationId: "conv_smoke_test",
      timezone: "America/Los_Angeles",
      owner: "Avery Cole",
      email: "lead.com",
      phoneNumber: "+15550100",
    },
  },
  "create-human-followup": {
    path: "/api/tools/create-human-followup",
    payload: {
      leadId: "TR-SMOKE-1002",
      conversationId: "conv_smoke_test",
      reason: "Lead asked for DSCR financing details.",
      urgency: "medium",
      summary: "Lead is qualified but wants a human advisor to cover financing options.",
      preferredWindow: "Tomorrow after 3 PM Pacific",
      owner: "Avery Cole",
      email: "advisor-followup.com",
      phoneNumber: "+15550100",
    },
  },
  "suppress-contact": {
    path: "/api/tools/suppress-contact",
    payload: {
      leadId: "TR-SMOKE-1003",
      conversationId: "conv_smoke_test",
      suppressReason: "wrong_number",
      summary: "Reached the wrong person during a smoke test.",
      phoneNumber: "+15550100",
    },
  },
  "capture-outreach-disposition": {
    path: "/api/tools/capture-outreach-disposition",
    payload: {
      leadId: "TR-SMOKE-1004",
      conversationId: "conv_smoke_test",
      outcome: "nurture",
      qualificationStatus: "borderline",
      summary: "Lead is interested but needs to review timing with spouse.",
      budgetBand: "100k-149k",
      timeline: "60-90 days",
      targetMarkets: "Indianapolis; Kansas City",
      bookedStrategyCall: false,
      followupRequested: true,
      doNotCall: false,
    },
  },
};

loadEnvFile(path.join(voiceAgentsRoot, ".env.local"));
loadEnvFile(path.join(voiceAgentsRoot, ".env"));
loadEnvFile(path.join(demoDir, ".env.local"));
loadEnvFile(path.join(demoDir, ".env"));
loadEnvFile(path.join(backendDir, ".env.local"), true);
loadEnvFile(path.join(backendDir, ".env"), true);

const rawArgs = process.argv.slice(2);
const args = new Set(rawArgs);
const dryRun = args.has("--dry-run");
const allowNotImplemented = args.has("--allow-not-implemented") || args.has("--allow-501");
const configuredTimeoutMs = Number(getArgValue(rawArgs, "--timeout-ms") || 10000);
const timeoutMs = Number.isFinite(configuredTimeoutMs) ? configuredTimeoutMs : 10000;
const requestedTool = getArgValue(rawArgs, "--tool");
const backendBaseUrl = getBackendBaseUrl();
const selectedTools = requestedTool ? { [requestedTool]: tools[requestedTool] } : tools;

if (requestedTool && !tools[requestedTool]) {
  throw new Error(
    `Unknown tool '${requestedTool}'. Expected one of: ${Object.keys(tools).join(", ")}`,
  );
}

const results = [];
for (const [toolName, tool] of Object.entries(selectedTools)) {
  const url = joinUrl(backendBaseUrl, tool.path);
  const headers = buildHeaders();

  if (dryRun) {
    results.push({
      toolName,
      ok: true,
      dryRun: true,
      request: {
        method: "POST",
        url,
        headers: redactHeaders(headers),
        body: tool.payload,
      },
    });
    continue;
  }

  results.push(await postTool({ toolName, url, headers, payload: tool.payload, timeoutMs }));
}

const failures = results.filter(
  (result) =>
    !result.ok &&
    !(allowNotImplemented && result.status === 501),
);

console.log(
  JSON.stringify(
    {
      ok: failures.length === 0,
      dryRun,
      backendBaseUrl,
      allowNotImplemented,
      results,
    },
    null,
    2,
  ),
);

if (failures.length > 0) {
  process.exitCode = 1;
}

async function postTool({ toolName, url, headers, payload, timeoutMs: requestTimeoutMs }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await response.text();
    const body = safeJson(text);

    return {
      toolName,
      ok: response.ok,
      status: response.status,
      url,
      body,
    };
  } catch (error) {
    return {
      toolName,
      ok: false,
      url,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
}

function buildHeaders() {
  const headers = {
    "Content-Type": "application/json",
  };
  const secret =
    process.env.ELEVENLABS_TOOL_SHARED_SECRET ||
    process.env.BACKEND_TOOL_SHARED_SECRET ||
    process.env.BACKEND_SHARED_SECRET ||
    process.env.N8N_WEBHOOK_SHARED_SECRET;

  if (secret) {
    headers["X-Backend-Shared-Secret"] = secret;
  }

  return headers;
}

function redactHeaders(headers) {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [
      key,
      key.toLowerCase().includes("secret") ? "<redacted>" : value,
    ]),
  );
}

function getBackendBaseUrl() {
  return normalizeBaseUrl(
    process.env.BACKEND_BASE_URL ||
      process.env.BACKEND_PUBLIC_BASE_URL ||
      process.env.PUBLIC_BASE_URL ||
      "http://127.0.0.1:4330",
    "BACKEND_BASE_URL",
  );
}

function joinUrl(baseUrl, pathname) {
  return new URL(pathname.replace(/^\/+/, ""), `${normalizeBaseUrl(baseUrl)}/`).toString();
}

function normalizeBaseUrl(value, label = "base URL") {
  try {
    const url = new URL(value);
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    throw new Error(`${label} must be a valid absolute URL. Received: ${value}`);
  }
}

function getArgValue(rawArgsList, name) {
  const prefix = `${name}=`;
  const inline = rawArgsList.find((arg) => arg.startsWith(prefix));

  if (inline) {
    return inline.slice(prefix.length);
  }

  const index = rawArgsList.indexOf(name);
  if (index !== -1) {
    return rawArgsList[index + 1];
  }

  return undefined;
}

function safeJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function loadEnvFile(filePath, override = false) {
  let raw;

  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch {
    return;
  }

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) continue;
    const key = trimmed.slice(0, separatorIndex).trim();
    const value = stripQuotes(trimmed.slice(separatorIndex + 1).trim());

    if (override || !process.env[key]) {
      process.env[key] = value;
    }
  }
}

function stripQuotes(value) {
  if (
    (value.startsWith("\"") && value.endsWith("\"")) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}
