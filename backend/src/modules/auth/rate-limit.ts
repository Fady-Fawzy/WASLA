import { AppError } from "../../shared/errors/app-error.js";

/**
 * Fixed-window limiter for failed password attempts: sign-in is keyed by client IP + email, and
 * confirming the current password (change password) by account, whatever the IP.
 * In-process memory: resets on restart and is per server instance, which is fine for a single
 * backend process. A multi-instance deployment would need a shared store.
 */
export class SignInLimiter {
  private readonly failures = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly maxFailures = 10,
    private readonly windowMs = 15 * 60 * 1000,
  ) {}

  private key(ip: string, email: string): string {
    return `${ip}|${email.trim().toLowerCase()}`;
  }

  /** Throws 429 if this ip+email has used up its failed attempts. `ip` may also be a fixed scope name. */
  assertAllowed(ip: string, email: string): void {
    const key = this.key(ip, email);
    const entry = this.failures.get(key);
    if (!entry) return;
    const now = Date.now();
    if (entry.resetAt <= now) {
      this.failures.delete(key);
      return;
    }
    if (entry.count >= this.maxFailures) {
      const minutes = Math.ceil((entry.resetAt - now) / 60_000);
      throw new AppError({
        status: 429,
        title: "Too Many Attempts",
        detail: `Too many failed password attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
        code: "TOO_MANY_ATTEMPTS",
      });
    }
  }

  recordFailure(ip: string, email: string): void {
    const key = this.key(ip, email);
    const now = Date.now();
    const entry = this.failures.get(key);
    if (!entry || entry.resetAt <= now) {
      this.failures.set(key, { count: 1, resetAt: now + this.windowMs });
    } else {
      entry.count += 1;
    }
    if (this.failures.size > 10_000) {
      for (const [k, v] of this.failures) if (v.resetAt <= now) this.failures.delete(k);
    }
  }

  reset(ip: string, email: string): void {
    this.failures.delete(this.key(ip, email));
  }
}
