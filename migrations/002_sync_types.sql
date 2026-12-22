-- Brings an original-schema DB in line with database.sql. Safe to re-run.
BEGIN;

-- columns and constraints the code needed but the original schema lacked
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS cancel_requested BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_status_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_status_check
    CHECK (status IN ('queued','running','succeeded','failed','dead','cancelled'));

ALTER TABLE job_results DROP CONSTRAINT IF EXISTS job_results_status_check;
ALTER TABLE job_results ADD CONSTRAINT job_results_status_check
    CHECK (status IN ('running','succeeded','failed','cancelled'));

-- type and nullability fixes
-- (SET NOT NULL fails if any job has project_id NULL; fix those rows first)
ALTER TABLE jobs ALTER COLUMN project_id SET NOT NULL;
ALTER TABLE jobs ALTER COLUMN created_at TYPE TIMESTAMPTZ;

ALTER TABLE projects ALTER COLUMN created_at TYPE TIMESTAMPTZ;
ALTER TABLE projects ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE projects ALTER COLUMN name TYPE TEXT;

COMMIT;