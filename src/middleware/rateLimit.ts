import { command } from "../miniRedis";

const CAPACITY = 10;          // largest burst
const REFILL_PER_SECOND = 1;  // steady rate

type Bucket = { tokens: number; updatedAt: number };
const buckets = new Map<number, Bucket>();   // userId -> bucket

export function takeToken(userId: number, now = Date.now()): boolean {
    let bucket = buckets.get(userId);
    if (!bucket) {
        bucket = { tokens: CAPACITY, updatedAt: now };
        buckets.set(userId, bucket);
    }

    // add the tokens earned since the last request
    const seconds = (now - bucket.updatedAt) / 1000;
    bucket.tokens = Math.min(CAPACITY, bucket.tokens + seconds * REFILL_PER_SECOND);
    bucket.updatedAt = now;

    if (bucket.tokens < 1) return false;   // empty
    bucket.tokens -= 1;
    return true;
}

// main: one bucket per user, shared through Mini Redis
export async function allowRequest(userId: number): Promise<boolean> {
    try {
        const reply = await command(
            "RATELIMIT", `rate:${userId}`, String(CAPACITY), String(REFILL_PER_SECOND));
        return reply === 1;
    } catch {
        return takeToken(userId);   // Mini Redis is down
    }
}