import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

interface Bucket {
  timestamps: number[];
}

@Injectable()
export class RateLimitService {
  private readonly buckets = new Map<string, Bucket>();

  consume(key: string, maxRequests: number, windowMs: number): void {
    const now = Date.now();
    const cutoff = now - windowMs;
    const existing = this.buckets.get(key) ?? { timestamps: [] };
    const active = existing.timestamps.filter((t) => t > cutoff);

    if (active.length >= maxRequests) {
      throw new HttpException(
        {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please try again shortly.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    active.push(now);
    this.buckets.set(key, { timestamps: active });

    if (this.buckets.size > 10000) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.timestamps.every((t) => t <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }
  }
}
