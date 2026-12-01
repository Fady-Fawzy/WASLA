import type { AccountStatus } from "../constants/domain.js";

export interface AppErrorOptions {
  status: number;
  title: string;
  detail: string;
  code: string;
  errors?: Record<string, string[]>;
  accStatus?: AccountStatus;
}

/**
 * Base operational error mapped cleanly to RFC 7807 ProblemDetails HTTP responses.
 */
export class AppError extends Error {
  public readonly status: number;
  public readonly title: string;
  public readonly detail: string;
  public readonly code: string;
  public readonly errors?: Record<string, string[]>;
  public readonly accStatus?: AccountStatus;

  constructor(options: AppErrorOptions) {
    super(options.detail);
    this.name = new.target.name;
    this.status = options.status;
    this.title = options.title;
    this.detail = options.detail;
    this.code = options.code;
    this.errors = options.errors;
    this.accStatus = options.accStatus;
  }
}

export class BadRequestError extends AppError {
  constructor(detail: string, code: string = "BAD_REQUEST") {
    super({ status: 400, title: "Bad Request", detail, code });
  }
}

export class UnauthorizedError extends AppError {
  constructor(detail: string = "Authentication is required.", code: string = "UNAUTHORIZED") {
    super({ status: 401, title: "Unauthorized", detail, code });
  }
}

export class ForbiddenError extends AppError {
  constructor(
    detail: string = "You do not have permission to perform this action.",
    code: string = "FORBIDDEN",
    accStatus?: AccountStatus,
  ) {
    super({ status: 403, title: "Forbidden", detail, code, accStatus });
  }
}

export class NotFoundError extends AppError {
  constructor(detail: string = "The requested resource was not found.", code: string = "NOT_FOUND") {
    super({ status: 404, title: "Not Found", detail, code });
  }
}

export class ConflictError extends AppError {
  constructor(detail: string, code: string = "CONFLICT") {
    super({ status: 409, title: "Conflict", detail, code });
  }
}

export class ValidationError extends AppError {
  constructor(
    errors: Record<string, string[]>,
    detail: string = "One or more validation errors occurred.",
    code: string = "VALIDATION_ERROR",
  ) {
    super({ status: 422, title: "Validation Failed", detail, code, errors });
  }
}

export class NotImplementedError extends AppError {
  constructor(
    detail: string = "This endpoint is not implemented yet.",
    code: string = "NOT_IMPLEMENTED",
  ) {
    super({ status: 501, title: "Not Implemented", detail, code });
  }
}
