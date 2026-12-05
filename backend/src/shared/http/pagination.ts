import { count, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Database } from "../../config/database.js";

/** Page envelope for every list endpoint (API-DATA-CONTRACTS §0.4). */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PageFilter {
  page: number;
  pageSize: number;
}

/** Shared `page` / `pageSize` query fields. BD-09 (page limits) is open; 100 is the provisional maximum. */
export function pageQueryFields(defaultPageSize = 20) {
  return {
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(defaultPageSize),
  };
}

/** Optional `?someId=` filter: a positive PostgreSQL INTEGER. */
export const idFilter = z.coerce.number().int().min(1).max(2_147_483_647).optional();

/** Optional free-text `?status=` filter for VARCHAR(50) status columns without a fixed value set. */
export const statusFilter = z.string().trim().min(1).max(50).optional();

export function offsetOf({ page, pageSize }: PageFilter): number {
  return (page - 1) * pageSize;
}

export function toPage<T>(items: T[], total: number, { page, pageSize }: PageFilter): Page<T> {
  return { items, total, page, pageSize };
}

/** Counts the rows of `table` matching `where` (no filter when undefined). */
export async function countRows(db: Database, table: PgTable, where: SQL | undefined): Promise<number> {
  const [row] = await db.select({ total: count() }).from(table).where(where);
  return row?.total ?? 0;
}
