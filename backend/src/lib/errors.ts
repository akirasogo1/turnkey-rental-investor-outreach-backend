import type { NextFunction, Request, Response } from "express";

import { errorResponse } from "./responses.js";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly responseBody?: unknown;

  constructor(message: string, statusCode = 500, responseBody?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.responseBody = responseBody;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Bad request.", responseBody?: unknown) {
    super(message, 400, responseBody);
    this.name = "BadRequestError";
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized.", responseBody?: unknown) {
    super(message, 401, responseBody);
    this.name = "UnauthorizedError";
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict.", responseBody?: unknown) {
    super(message, 409, responseBody);
    this.name = "ConflictError";
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Route not found.", responseBody?: unknown) {
    super(message, 404, responseBody);
    this.name = "NotFoundError";
  }
}

export class NotImplementedError extends AppError {
  constructor(message = "This endpoint is not implemented yet.") {
    super(message, 501);
    this.name = "NotImplementedError";
  }
}

export function notFoundHandler(
  request: Request,
  _response: Response,
  next: NextFunction
): void {
  next(new NotFoundError(`No route found for ${request.method} ${request.originalUrl}.`));
}

export function errorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction
): void {
  const normalizedError =
    error instanceof AppError
      ? error
      : new AppError(error instanceof Error ? error.message : "Unexpected server error.");

  response
    .status(normalizedError.statusCode)
    .json(normalizedError.responseBody ?? errorResponse(normalizedError.message));
}
