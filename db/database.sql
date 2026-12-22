CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (LOWER(email));


CREATE TABLE IF NOT EXISTS projects (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);


CREATE TABLE IF NOT EXISTS jobs (
    id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id),

    command TEXT NOT NULL,

    IMAGE TEXT NOT NULL,

    STATUS TEXT NOT NULL DEFAULT 'queued'
        CHECK(
            status IN (
                'queued','dead','failed','succeeded','running','cancelled'
            )
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    attempts INTEGER NOT NULL  DEFAULT 0  
        CHECK (attempts>=0 ),

    max_retries INTEGER NOT NULL DEFAULT 3
        CHECK (max_retries>=0),

    lease_until TIMESTAMPTZ NULL,

    timeout_seconds INTEGER NOT NULL DEFAULT 60
        CHECK (timeout_seconds > 0),
    
    lease_token UUID NULL,
    cancel_requested BOOLEAN NOT NULL DEFAULT false,
    run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    idempotency_key TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_idempotency ON jobs (project_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS job_results (
    id SERIAL PRIMARY KEY,
    job_id INTEGER NOT NULL
        REFERENCES jobs(id) 
        ON DELETE CASCADE,
    
    attempt_number INTEGER NOT NULL
        CHECK (attempt_number>0),
    
    status TEXT NOT NULL 
        CHECK (
            status IN (
                'running','succeeded','failed','cancelled'
            )
        ),
    
    stdout TEXT NULL,
    stderr TEXT NULL,
    error_message TEXT NULL,
    exit_code INTEGER NULL,
    started_at TIMESTAMPTZ NOT  NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ NULL,

    UNIQUE (job_id,attempt_number)
);

