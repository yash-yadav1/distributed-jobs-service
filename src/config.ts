function positiveNumber(name: string, fallback: number): number {
    const raw = process.env[name];
    if (raw === undefined) return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) {
        throw new Error(`${name} must be a positive number`);
    }
    return n;
}

export const LEASE_SECONDS = positiveNumber("LEASE_SECONDS", 90);
export const HEARTBEAT_MS = positiveNumber("HEARTBEAT_MS", 30_000);
export const POLL_MS = positiveNumber("POLL_MS", 2000);
export const REAPER_POLL_MS = positiveNumber("REAPER_POLL_MS", 10000);
