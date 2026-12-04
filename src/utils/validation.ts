import { JobStatus } from "../types";

const VALID_STATUSES = new Set<JobStatus>([
    "queued",
    "running",
    "succeeded",
    "failed",
    "dead",
    "cancelled",
]);

export function parseId(value: string | undefined): number | null {
    if (!value) {
        return null;
    }

    const id = Number(value);

    if (!Number.isInteger(id) || id <= 0) {
        return null;
    }

    return id;
}

export function isValidJobStatus(
    value: unknown
): value is JobStatus {
    return (
        typeof value === "string" &&
        VALID_STATUSES.has(value as JobStatus)
    );
}

export function isValidString(
    value: unknown
): value is string {
    return typeof value === "string" && value.trim().length > 0;
}