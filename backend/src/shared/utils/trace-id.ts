import { randomUUID } from "node:crypto";
import type { Request } from "express";

declare global {
  namespace Express {
    interface Locals {
      traceId?: string;
    }
  }
}

/**
 * Generates or retrieves a request-scoped correlation identifier without trusting arbitrary oversized headers.
 */
export function resolveTraceId(req: Request): string {
  const incoming = req.header("x-request-id")?.trim();
  if (incoming && incoming.length <= 64 && /^[a-zA-Z0-9_-]+$/.test(incoming)) {
    return incoming;
  }
  return randomUUID();
}
