import { AppError } from '../../shared/errors/index.js';

/**
 * Process-local sliding-window rate limiter for authentication endpoints.
 * Note: For multi-instance horizontal scaling, replace the in-memory store
 * with a shared store (e.g. Redis) in a future infrastructure phase.
 */
export class LoginRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  public checkAndRecord(key: string, maxAttempts: number, windowMs: number, nowMs = Date.now()): void {
    const cutoff = nowMs - windowMs;
    const existing = this.buckets.get(key) || [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= maxAttempts) {
      this.buckets.set(key, recent);
      throw new AppError(
        'Too many authentication attempts. Please wait and try again later.',
        429,
        'RATE_LIMIT_EXCEEDED'
      );
    }

    recent.push(nowMs);
    this.buckets.set(key, recent);

    // Prevent unbounded memory growth
    if (this.buckets.size > 10000) {
      for (const [k, timestamps] of this.buckets.entries()) {
        if (timestamps.every((t) => t <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }
  }

  public clearAll(): void {
    this.buckets.clear();
  }
}

export const loginRateLimiter = new LoginRateLimiter();
