export type JobStatus =
    | "queued"
    | "running"
    | "succeeded"
    | "failed"
    | "dead"
    | "cancelled";

export type Job = {
    id: number;
    project_id: number;
    command: string;
    image: string;
    status: JobStatus;
    created_at: string;
    attempts: number;
    max_retries: number;
    lease_until: Date | null;
    lease_token: string | null;
    timeout_seconds: number;
    cancel_requested: boolean;
};

export type JobResultStatus =
    | "running"
    | "succeeded"
    | "failed"
    | "cancelled";

export type JobResult = {
    id: number;
    job_id: number;
    attempt_number: number;
    status: JobResultStatus;
    stdout: string | null;
    stderr: string | null;
    error_message: string | null;
    exit_code: number | null;
    started_at: Date;
    finished_at: Date | null;
};