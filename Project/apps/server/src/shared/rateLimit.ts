export interface RouteRateLimitConfig {
  rateLimit: {
    max: number;
    timeWindow: string;
  };
}

/**
 * Shared Fastify per-route rate-limit config builder (disabled cleanly in test contexts).
 */
export function buildRouteRateLimit(
  max: number,
  timeWindow = '1 minute',
  disabled = false,
): RouteRateLimitConfig | undefined {
  if (disabled) {
    return undefined;
  }
  return {
    rateLimit: {
      max,
      timeWindow,
    },
  };
}
