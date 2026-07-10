/**
 * Random per-process secret that lets the cron scheduler / cron run
 * endpoints call other internal API routes (e.g. /api/reports/data-dump)
 * without a session cookie.
 *
 * The secret is generated on first read and lives only in memory of the
 * running Node process — it never leaves the server, never hits the DB.
 */

import { randomBytes } from "crypto";

const globalForSecret = globalThis as unknown as { __internalCronSecret?: string };

export const INTERNAL_CRON_HEADER = "x-internal-cron-secret";

export function getInternalCronSecret(): string {
  if (!globalForSecret.__internalCronSecret) {
    globalForSecret.__internalCronSecret = randomBytes(32).toString("hex");
  }
  return globalForSecret.__internalCronSecret;
}

export function isInternalCronRequest(request: Request): boolean {
  const got = request.headers.get(INTERNAL_CRON_HEADER);
  if (!got) return false;
  // Constant-time-ish compare (lengths first to avoid generating the
  // secret just for an attacker probe).
  const expected = globalForSecret.__internalCronSecret;
  if (!expected) return false;
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i += 1) {
    diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
