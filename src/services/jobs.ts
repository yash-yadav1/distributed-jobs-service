import { Job, JobStatus, JobResult, JobResultStatus } from "../types";
import { pool } from "../db";
import {randomUUID} from "node:crypto";

const validStatuses : JobStatus[] = ["queued" , "running" , "succeeded" , "failed" , "dead"];

export async function createJob(project_id: number , command:string ,image:string) : Promise<Job>{
    const result = await pool.query(
        `INSERT INTO jobs (project_id,command, image, status)
         VALUES ($1, $2, $3,$4)
         RETURNING *`,
        [project_id,command, image, "queued"]
    );
    return result.rows[0];
}


export async function getJobs():Promise<Job[]> {
    const result=await pool.query(
        "SELECT * FROM jobs ORDER BY id"
    );
    return result.rows;
}

export async function getJob(id: number): Promise <Job | undefined> {
    const result=await pool.query(
        "SELECT * FROM jobs where id=$1",[id]
    );
    return result.rows[0];
}

export async function updateJobStatus(id: number,status : JobStatus) : Promise<{job?: Job,error?: string}> {

    if (!validStatuses.includes(status)) {
        return {error: "invalid status "};
    }
    
    if (status !== "queued" && status !== "dead") {
        return { error: "This status must be changed through the job execution lifecycle" }; 
    }

    const result = await pool.query(
        `UPDATE jobs
         SET status = $1,
         lease_until=NULL,
         lease_token=NULL
         WHERE id = $2
         AND status = 'queued'
         RETURNING *`,
        [status, id]
    );

    if (result.rows.length === 0) { 
        const existing = await pool.query( 
            `SELECT id, status FROM jobs WHERE id = $1`, [id] 
        ); 

        if (existing.rows.length === 0) { 
            return { error: "Job not found" }; 
        } 

        return {
            error: `Cannot change job from status '${existing.rows[0].status}' using this operation` 
        }; 

    }

    return {
        job: result.rows[0]
    };
}


export async function getJobsByProject(projectId: number) : Promise<Job[]>{
    const result = await pool.query(
        `SELECT *
         FROM jobs
         WHERE project_id = $1
         ORDER BY id`,
        [projectId]
    );

    return result.rows;
}


export async function claimJob() : Promise<Job | undefined>{
    const client=await pool.connect();

    try{
        await client.query("BEGIN");
        const result = await client.query(`
            SELECT *
            FROM jobs
            WHERE status = 'queued'
            ORDER BY id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
        `);

        if(result.rows.length===0) {
            await client.query("COMMIT");
            return undefined;
        }
        const job=result.rows[0];
        const leaseToken=randomUUID();


        const updated = await client.query(
            `UPDATE jobs
            SET status = 'running',
                attempts = attempts + 1,
                lease_until = NOW() + INTERVAL '90 seconds',
                lease_token = $1
            WHERE id = $2
            RETURNING *`,
            [leaseToken, job.id]
        );

        const claimedJob = updated.rows[0];

        await client.query(
            `INSERT INTO job_results (
                job_id,
                attempt_number,
                status
            )
            VALUES ($1, $2, 'running')`,
            [claimedJob.id, claimedJob.attempts]
        );

        await client.query("COMMIT");

        return claimedJob;
        
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    }finally {
        client.release();
    }
}


export async function completeJob(id : number,leaseToken: string,status: "succeeded"| "failed") : Promise<Job | undefined>{
    const result=await pool.query(
        `UPDATE jobs
         SET status = $1,
            lease_until = NULL,
            lease_token = NULL
        WHERE id = $2
            AND status = 'running'
            AND lease_token = $3
         RETURNING *`,
        [status, id,leaseToken]
    );
    return result.rows[0];
}


export async function failJob(id: number ,leaseToken: string) : Promise<Job | undefined > {
    const result=await pool.query(
        `
        UPDATE jobs
        SET status = CASE
                WHEN attempts <= max_retries
                THEN 'queued'
                ELSE 'dead'
            END,
            lease_until = NULL,
            lease_token = NULL
        WHERE id = $1
            AND status = 'running'
            AND lease_token = $2
         RETURNING *
        `
        ,[id,leaseToken]
    );
    return result.rows[0];
}


export async function renewLease(id: number ,leaseToken: string ) : Promise<Job | undefined> {
    const result= await  pool.query(
        `
        UPDATE jobs
        SET lease_until = NOW() + INTERVAL '90 seconds'
        WHERE id = $1
          AND status = 'running'
          AND lease_token = $2
          AND lease_until > NOW()
        RETURNING *
        `,
        [id, leaseToken]
    );
    return result.rows[0];
}


export async function createJobResult(
    jobId: number,
    attemptNumber: number
): Promise<JobResult> {

    const result = await pool.query(
        `INSERT INTO job_results (
            job_id,
            attempt_number,
            status
        )
        VALUES ($1, $2, 'running')
        RETURNING *`,
        [jobId, attemptNumber]
    );

    return result.rows[0];
}


export async function updateJobResult(
    jobId: number,
    attemptNumber: number,
    leaseToken: string,
    status: JobResultStatus,
    stdout: string | null,
    stderr: string | null,
    exitCode: number | null,
    errorMessage: string | null
): Promise<JobResult | undefined> {

    const result = await pool.query(
        `UPDATE job_results
         SET
            status = $1,
            stdout = $2,
            stderr = $3,
            exit_code = $4,
            error_message = $5,
            finished_at = NOW()
         WHERE job_id = $6
            AND attempt_number = $7
            AND EXISTS (
                SELECT 1
                FROM jobs
                WHERE jobs.id = $6
                    AND jobs.status = 'running'
                    AND jobs.lease_token = $8
            )
         RETURNING *`,
        [
            status,
            stdout,
            stderr,
            exitCode,
            errorMessage,
            jobId,
            attemptNumber,
            leaseToken
        ]
    );

    return result.rows[0];
}



//try to cancel the job if possible   ,if queued cancel 
export async function requestJobCancellation(id: number): Promise<Job | undefined> {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        // First try to cancel a queued job immediately.
        const queuedResult = await client.query(
            `
            UPDATE jobs
            SET status = 'cancelled'
            WHERE id = $1
              AND status = 'queued'
            RETURNING *
            `,
            [id]
        );
        if (queuedResult.rows.length > 0) {
            await client.query("COMMIT");
            return queuedResult.rows[0];
        }

        // If it is running, only request cancellation.
        const runningResult = await client.query(
            `
            UPDATE jobs
            SET cancel_requested = TRUE
            WHERE id = $1
              AND status = 'running'
            RETURNING *
            `,
            [id]
        );

        await client.query("COMMIT");
        if (runningResult.rows.length > 0) {
            return runningResult.rows[0];
        }
        return undefined;

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
}


//worker uses this function to cancel running job after job cancellation request
export async function cancelJob( id: number,leaseToken: string): Promise<Job | undefined> {

    const result = await pool.query(
        `
        UPDATE jobs
        SET
            status = 'cancelled',
            lease_until = NULL,
            lease_token = NULL,
            cancel_requested = FALSE
        WHERE id = $1
          AND status = 'running'
          AND lease_token = $2
        RETURNING *
        `,
        [id, leaseToken]
    );

    return result.rows[0];
}