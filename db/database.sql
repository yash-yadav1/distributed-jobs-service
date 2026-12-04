CREATE TABLE IF NOT EXISTS projects (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS jobs (
    id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id),

    command TEXT NOT NULL,

    IMAGE TEXT NOT NULL,

    STATUS TEXT NOT NULL DEFAULT 'queued'
        CHECK(
            status IN (
                'queued','dead','failed','succeeded','running'
            )
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    attempts INTEGER NOT NULL  DEFAULT 0  
        CHECK (attempts>=0 ),

    max_retries INTEGER NOT NULL DEFAULT 3
        CHECK (max_retries>=0),

    lease_until TIMESTAMPTZ NULL,
    lease_token UUID NULL,

    timeout_seconds INTEGER NOT NULL DEFAULT 60
        CHECK (timeout_seconds > 0)
);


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
                'succeeded','failed'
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

