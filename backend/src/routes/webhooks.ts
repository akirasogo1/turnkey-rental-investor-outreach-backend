import { Router, type NextFunction, type Response } from "express";

import { env } from "../config/env.js";
import {
  type RawBodyRequest,
  verifyElevenLabsSignature
} from "../lib/auth.js";
import { UnauthorizedError } from "../lib/errors.js";
import { PostCallReconciliationService } from "../services/post-call-reconciliation.js";

export function createWebhooksRouter(
  service = new PostCallReconciliationService()
): Router {
  const router = Router();

  const handler = async (
    request: RawBodyRequest,
    response: Response,
    next: NextFunction
  ) => {
    try {
      const isValid = verifyElevenLabsSignature({
        signatureHeader: request.header("ElevenLabs-Signature"),
        rawBody: request.rawBody,
        secret: env.ELEVENLABS_POST_CALL_WEBHOOK_SECRET
      });

      if (!isValid) {
        throw new UnauthorizedError("invalid_elevenlabs_signature", {
          status: "error",
          message: "invalid_elevenlabs_signature"
        });
      }

      response.json(await service.process(request.body));
    } catch (error) {
      next(error);
    }
  };

  router.post("/", handler);
  router.post("/elevenlabs/post-call", handler);

  return router;
}
