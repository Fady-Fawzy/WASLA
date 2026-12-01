import type { RequestHandler } from "express";
import { NotFoundError } from "../shared/errors/app-error.js";

/**
 * Handles unmatched routes cleanly through the centralized RFC 7807 error pipeline.
 */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(
    new NotFoundError(
      `Route ${req.method} ${req.originalUrl} was not found.`,
      "NOT_FOUND",
    ),
  );
};
