import { test, before, afterEach, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "crypto";
import { pool } from "../src/db";
import { claimJob, completeJob ,failJob} from "../src/services/jobs";

let projectId: number;

before(async () => {
    // claimJob takes ANY queued job, so the queue must be empty
    const busy = await pool.query("SELECT id FROM jobs WHERE status IN ('queued', 'running')");
    assert.equal(busy.rows.length, 0, "clear queued/running jobs first");

    const project = await pool.query("INSERT INTO projects (name) VALUES ('test') RETURNING id");
    projectId = project.rows[0].id;
});

afterEach(async () => {
    await pool.query("DELETE FROM jobs WHERE project_id = $1", [projectId]);
});

after(async () => {
    await pool.query("DELETE FROM projects WHERE id = $1", [projectId]);
    await pool.end();
});

async function addJob(maxRetries=3) {
    await pool.query(
        "INSERT INTO jobs (project_id, command, image, max_retries) VALUES ($1, 'true', 'alpine', $2)",
        [projectId,maxRetries]);
}

test("two claims at once: only one gets the job", async () => {
    await addJob();

    const results = await Promise.all([claimJob(), claimJob()]);

    assert.equal(results.filter((job) => job).length, 1);
});

test("wrong lease token cannot complete a job", async () => {
    await addJob();
    const job = await claimJob();
    assert.ok(job); // stop here if nothing was claimed

    const output = await completeJob(job.id, randomUUID(), "succeeded");
    assert.equal(output, undefined);         // the update was rejected

    const { rows } = await pool.query("SELECT status FROM jobs WHERE id = $1", [job.id]);
    assert.equal(rows[0].status, "running"); // check if the job is untouched
});


test("failure with retry attempts left", async () => {
    await addJob();
    const job = await claimJob();
    assert.ok(job); // stop here if nothing was claimed

    const output = await failJob(job.id, job.lease_token!);
    assert.ok(output);                          // a row was updated
    assert.equal(output.status, "queued");
    assert.equal(output.lease_token, null);     // real null, not the text 'NULL'

    const { rows } = await pool.query("SELECT status FROM jobs WHERE id = $1", [job.id]);
    assert.equal(rows[0].status, "queued"); // check if the job is queued back
});

test("failure with  no retry attempts left", async () => {
    await addJob(0);
    const job = await claimJob();
    assert.ok(job); // stop here if nothing was claimed

    const output = await failJob(job.id, job.lease_token!);
    assert.ok(output);                          // a row was updated
    assert.equal(output.status, "dead");
    assert.equal(output.lease_token, null);     // real null, not the text 'NULL'

    const { rows } = await pool.query("SELECT status FROM jobs WHERE id = $1", [job.id]);
    assert.equal(rows[0].status, "dead"); // check if the job is dead
});
