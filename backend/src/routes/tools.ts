import { Router } from "express";

import { requireToolSharedSecret } from "../lib/auth.js";
import { ToolWorkflowService } from "../services/tool-workflows.js";

export function createToolsRouter(service = new ToolWorkflowService()): Router {
  const router = Router();

  router.post("/check-booking-slots", requireToolSharedSecret, async (request, response, next) => {
    try {
      response.json(await service.checkBookingSlots(request.body));
    } catch (error) {
      next(error);
    }
  });

  router.post("/reserve-strategy-call", requireToolSharedSecret, async (request, response, next) => {
    try {
      response.json(await service.reserveStrategyCall(request.body));
    } catch (error) {
      next(error);
    }
  });

  router.post("/create-human-followup", requireToolSharedSecret, async (request, response, next) => {
    try {
      response.json(await service.createHumanFollowup(request.body));
    } catch (error) {
      next(error);
    }
  });

  router.post("/suppress-contact", requireToolSharedSecret, async (request, response, next) => {
    try {
      response.json(await service.suppressContact(request.body));
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/capture-outreach-disposition",
    requireToolSharedSecret,
    async (request, response, next) => {
      try {
        response.json(await service.captureOutreachDisposition(request.body));
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
