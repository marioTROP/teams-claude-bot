'use strict';

// Lightweight in-memory rate limiter (no external deps)
// Fixed window per key with Retry-After header

function defaultKeyGenerator(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function createRateLimiter(options = {}) {
  const windowMs = Number(options.windowMs || 60_000);
  const max = Number(options.max || 100);
  const keyGenerator = options.keyGenerator || defaultKeyGenerator;

  // state: Map<key, { count: number, bucket: number }>
  const counters = new Map();

  return function rateLimiter(req, res, next) {
    try {
      const key = keyGenerator(req);
      const now = Date.now();
      const bucket = Math.floor(now / windowMs);
      const entry = counters.get(key);

      if (!entry || entry.bucket !== bucket) {
        counters.set(key, { count: 1, bucket });
        return next();
      }

      entry.count += 1;
      if (entry.count > max) {
        const resetMs = (bucket + 1) * windowMs - now;
        res.setHeader('Retry-After', Math.ceil(resetMs / 1000));
        return res.status(429).json({ error: 'rate_limited', retryAfterMs: resetMs });
      }

      return next();
    } catch (e) {
      // Fail-closed on limiter errors for security
      console.error('Rate limiter error:', e.message);
      return res.status(503).json({ 
        error: 'service_unavailable', 
        message: 'Rate limiting service temporarily unavailable' 
      });
    }
  };
}

module.exports = { createRateLimiter };

