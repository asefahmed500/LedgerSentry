interface Bucket {
  count: number
  resetAt: number
}

const buckets = new Map<string, Bucket>()
const MAX_KEYS = 10_000

export interface RateLimitResult {
  ok: boolean
  limit: number
  remaining: number
  retryAfterSeconds: number
  resetAt: number
}

/**
 * Fixed-window in-memory limiter. Good enough for a single-instance deployment;
 * for multi-instance/serverless deployments swap the store for Redis while
 * keeping this interface.
 */
export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now()

  if (buckets.size > MAX_KEYS) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey)
    }
  }

  const current = buckets.get(key)
  if (!current || current.resetAt <= now) {
    const bucket = { count: 1, resetAt: now + windowMs }
    buckets.set(key, bucket)
    return {
      ok: true,
      limit,
      remaining: limit - 1,
      retryAfterSeconds: 0,
      resetAt: bucket.resetAt,
    }
  }

  current.count++
  if (current.count > limit) {
    return {
      ok: false,
      limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      resetAt: current.resetAt,
    }
  }

  return {
    ok: true,
    limit,
    remaining: limit - current.count,
    retryAfterSeconds: 0,
    resetAt: current.resetAt,
  }
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) return forwarded.split(",")[0]!.trim()
  return request.headers.get("x-real-ip") || "local"
}

export function tooManyRequests(result: RateLimitResult): Response {
  return Response.json(
    {
      ok: false,
      error: `Too many requests. Try again in ${result.retryAfterSeconds}s.`,
    },
    {
      status: 429,
      headers: {
        "retry-after": String(result.retryAfterSeconds),
        "x-ratelimit-limit": String(result.limit),
        "x-ratelimit-remaining": "0",
      },
    },
  )
}

/** Test-only hook so suites can start each scenario from a clean window. */
export function resetRateLimits() {
  buckets.clear()
}
