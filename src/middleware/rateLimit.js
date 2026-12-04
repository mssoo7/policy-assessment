import { rateLimit } from 'express-rate-limit';

const ONE_MINUTE = 60 * 1000;

// Counts per IP, in memory. With several servers behind a load balancer, use a shared store (e.g. Redis).
export const limitPerMinute = (limit) =>
  rateLimit({
    windowMs: ONE_MINUTE,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later' },
  });
