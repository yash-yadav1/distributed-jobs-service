
-- Idempotent enqueue: one job per (project, key). NULL keys are exempt.
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_idempotency
ON jobs (project_id, idempotency_key)
WHERE idempotency_key IS NOT NULL;