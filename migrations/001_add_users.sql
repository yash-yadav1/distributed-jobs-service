-- Create users table

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,

    username TEXT NOT NULL,

    email TEXT NOT NULL,

    password_hash TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- Prevent duplicate emails (case-insensitive)

CREATE UNIQUE INDEX users_email_unique
ON users (LOWER(email));


-- Add ownership to existing projects

ALTER TABLE projects
ADD COLUMN user_id INTEGER
REFERENCES users(id)
ON DELETE CASCADE;


-- Index for efficient project ownership lookups

CREATE INDEX idx_projects_user_id
ON projects(user_id);
