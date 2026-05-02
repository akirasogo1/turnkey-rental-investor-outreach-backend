import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { z } from "zod";

const configDir = dirname(fileURLToPath(import.meta.url));
const backendDir = resolve(configDir, "../..");
const repoRootDir = resolve(backendDir, "../../..");

const repoRootEnvLocalPath = resolve(repoRootDir, ".env.local");
const backendEnvLocalPath = resolve(backendDir, ".env.local");

if (existsSync(repoRootEnvLocalPath)) {
  dotenv.config({ path: repoRootEnvLocalPath });
}

if (existsSync(backendEnvLocalPath)) {
  dotenv.config({ path: backendEnvLocalPath, override: true });
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4330),
  PUBLIC_BASE_URL: z.string().url().default("http://127.0.0.1:4330"),
  BACKEND_PUBLIC_BASE_URL: z.string().url().optional(),
  JSON_BODY_LIMIT: z.string().default("1mb"),
  ELEVENLABS_WEBHOOK_BODY_LIMIT: z.string().default("2mb"),
  ATTIO_API_BASE_URL: z.string().url().default("https://api.attio.com"),
  ATTIO_API_KEY: z.string().optional(),
  ATTIO_PERSONAL_ACCESS_TOKEN: z.string().optional(),
  ATTIO_LIST_SLUG: z.string().default("turnkey_rental_lead_desk"),
  ATTIO_CALL_ACTIVITY_OBJECT_SLUG: z.string().default("turnkey_call_activities"),
  ATTIO_MEETING_OBJECT_SLUG: z.string().default("turnkey_meetings"),
  N8N_WEBHOOK_SHARED_SECRET: z.string().optional(),
  BACKEND_SHARED_SECRET: z.string().optional(),
  ELEVENLABS_API_KEY: z.string().optional(),
  ELEVENLABS_AGENT_ID: z.string().optional(),
  ELEVENLABS_AGENT_PHONE_NUMBER_ID: z.string().optional(),
  ELEVENLABS_POST_CALL_WEBHOOK_SECRET: z.string().optional(),
  ELEVENLABS_WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().int().positive().default(300),
  ALLOW_UNSIGNED_ELEVENLABS_WEBHOOKS: z.coerce.boolean().default(false)
});

export type AppEnv = z.infer<typeof envSchema>;

export const env: AppEnv = envSchema.parse(process.env);
