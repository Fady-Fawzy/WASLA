// Conversions used when mapping database rows to API DTOs.

/**
 * NUMERIC columns arrive as exact decimal strings. They are sent as JSON numbers, matching the
 * existing account DTOs. BD-13 (decimals on the wire) is still open: change only this function if
 * the decision is to send strings.
 */
export function toNumber(value: string): number;
export function toNumber(value: string | null): number | null;
export function toNumber(value: string | null): number | null {
  return value === null ? null : Number(value);
}

/** Groups child rows by a parent key, for attaching line items to a page of parents. */
export function groupBy<T, K>(rows: readonly T[], key: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const k = key(row);
    const bucket = groups.get(k);
    if (bucket) bucket.push(row);
    else groups.set(k, [row]);
  }
  return groups;
}

/** TIMESTAMP(0) columns arrive as Date and are sent as ISO 8601 strings (BD-11 time zone still open). */
export function toIso(value: Date): string;
export function toIso(value: Date | null): string | null;
export function toIso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}
