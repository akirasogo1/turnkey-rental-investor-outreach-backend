import { Router } from "express";

import { requireToolSharedSecret } from "../lib/auth.js";
import { LaunchWorkflowService } from "../services/launch-workflow.js";

export function createLaunchRouter(service = new LaunchWorkflowService()): Router {
  const router = Router();

  router.post("/next-lead", requireToolSharedSecret, async (_request, response, next) => {
    try {
      response.json(await service.launchNextLead());
    } catch (error) {
      next(error);
    }
  });

  return router;
}
