import type { RequestHandler } from 'express';
export function limit(max: number): RequestHandler {
  const counts = new Map<string, { reset: number; n: number }>();
  setInterval(() => {
    for (const [key, b] of counts) if (b.reset <= Date.now()) counts.delete(key);
  }, 60000).unref();
  return (req, res, next) => {
    const key = req.ip || 'local',
      now = Date.now();
    let b = counts.get(key);
    if (!b || b.reset <= now) {
      b = { reset: now + 60000, n: 0 };
      counts.set(key, b);
    }
    if (++b.n > max) {
      res
        .set('Retry-After', String(Math.ceil((b.reset - now) / 1000)))
        .status(429)
        .json({ success: false, message: 'Too many requests. Please wait and retry.' });
      return;
    }
    next();
  };
}
