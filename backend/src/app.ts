import express, { type Express } from "express";

import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./lib/errors.js";
import type { RawBodyRequest } from "./lib/auth.js";
import { successResponse } from "./lib/responses.js";
import { createLaunchRouter } from "./routes/launch.js";
import { createToolsRouter } from "./routes/tools.js";
import { createWebhooksRouter } from "./routes/webhooks.js";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");

  app.use(
    express.json({
      limit: env.JSON_BODY_LIMIT,
      verify: (request: RawBodyRequest, _response, buffer) => {
        request.rawBody = buffer.toString("utf8");
      }
    })
  );
  app.use(express.urlencoded({ extended: true }));

  app.get(["/health", "/healthz", "/api/health"], (_request, response) => {
    response.json(
      successResponse({
        service: "turnkey-rental-agent-backend",
        status: "healthy",
        environment: env.NODE_ENV,
        uptimeSeconds: Math.round(process.uptime())
      })
    );
  });

  const toolsRouter = createToolsRouter();
  const launchRouter = createLaunchRouter();
  const webhooksRouter = createWebhooksRouter();

  app.use("/api/tools", toolsRouter);
  app.use("/api/launch", launchRouter);
  app.use("/api/webhooks", webhooksRouter);

  app.use("/webhook/turnkey-demo", toolsRouter);
  app.use("/webhook/turnkey-demo/elevenlabs-post-call", webhooksRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
