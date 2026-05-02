import crypto from "node:crypto";

import type { NextFunction, Request, Response } from "express";

import { env } from "../config/env.js";
import { UnauthorizedError } from "./errors.js";

export interface RawBodyRequest extends Request {
  rawBody?: string;
}

export function getToolSharedSecret(): string | undefined {
  return env.BACKEND_SHARED_SECRET || env.N8N_WEBHOOK_SHARED_SECRET;
}

export function requireToolSharedSecret(
  request: Request,
  _response: Response,
  next: NextFunction
): void {
  const configuredSecret = getToolSharedSecret();
  const receivedSecret =
    request.header("x-n8n-shared-secret") || request.header("x-backend-shared-secret") || "";

  if (!configuredSecret || !timingSafeEqualText(receivedSecret, configuredSecret)) {
    next(
      new UnauthorizedError("unauthorized", {
        status: "error",
        message: "unauthorized"
      })
    );
    return;
  }

  next();
}

export function verifyElevenLabsSignature(input: {
  signatureHeader?: string;
  rawBody?: string;
  secret?: string;
  toleranceSeconds?: number;
}): boolean {
  if (!input.secret) {
    return false;
  }

  if (!input.signatureHeader || !input.rawBody) {
    return false;
  }

  const parts = Object.fromEntries(
    input.signatureHeader
      .split(",")
      .map((part) => part.trim().split("="))
      .filter((pair): pair is [string, string] => pair.length === 2 && pair[0] !== "")
  );
  const timestamp = parts.t;
  const providedSignature = parts.v0 || parts.v1;
  if (!timestamp || !providedSignature) {
    return false;
  }

  const timestampSeconds = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(timestampSeconds)) {
    return false;
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds);
  if (ageSeconds > (input.toleranceSeconds ?? env.ELEVENLABS_WEBHOOK_TOLERANCE_SECONDS)) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac("sha256", input.secret)
    .update(`${timestamp}.${input.rawBody}`)
    .digest("hex");

  return timingSafeEqualText(providedSignature, expectedSignature, "hex");
}

function timingSafeEqualText(left: string, right: string, encoding: BufferEncoding = "utf8"): boolean {
  const leftBuffer = Buffer.from(left, encoding);
  const rightBuffer = Buffer.from(right, encoding);
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}
