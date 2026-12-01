import type { Response } from "express";
import type { AccountStatus } from "../constants/domain.js";

export interface ProblemDetails {
  title: string;
  status: number;
  detail: string;
  traceId: string;
  code: string;
  errors?: Record<string, string[]>;
  accStatus?: AccountStatus;
}

/**
 * Sends a sanitized RFC 7807 application/problem+json response matching frontend apiClient expectations.
 */
export function sendProblemDetails(res: Response, problem: ProblemDetails): void {
  const payload: ProblemDetails = {
    title: problem.title,
    status: problem.status,
    detail: problem.detail,
    traceId: problem.traceId,
    code: problem.code,
  };

  if (problem.errors && Object.keys(problem.errors).length > 0) {
    payload.errors = problem.errors;
  }

  if (problem.accStatus) {
    payload.accStatus = problem.accStatus;
  }

  res.status(problem.status).type("application/problem+json").json(payload);
}
