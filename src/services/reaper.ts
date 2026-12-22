import { pool } from "../db";

export interface ReapedJob {
    id: number;
    status: "queued" | "dead";
    attempts: number;
}

export async function reapExpiredJobs(): Promise<ReapedJob[]> {
    const client = await pool.connect();
    try{
        await client.query("BEGIN");
        /*
         * First find the jobs whose leases have expired.
         * FOR UPDATE prevents another operation from modifying
         * these jobs while the reaper is processing them.
         */
        const expiredJobs = await client.query(`
            SELECT id,attempts,max_retries
            FROM jobs
            WHERE status = 'running'
                AND lease_until IS  NULL OR lease_until < NOW()
            FOR UPDATE
        `);
        if(expiredJobs.rows.length === 0){
            await client.query("COMMIT");
            return [];
        }
        //mark the execution attempt as failed
        for(const job of expiredJobs.rows){
            const result = await client.query(
                `
                UPDATE job_results
                SET
                    status = 'failed',
                    error_message = 'Worker lease expired',
                    finished_at = NOW()
                WHERE job_id = $1
                AND attempt_number = $2
                AND status = 'running'
                RETURNING id
                `,
                [job.id, job.attempts]
            );
            if (result.rows.length === 0) {
                console.warn(
                    `Reaper: job ${job.id} attempt ${job.attempts} had no running result row ` +
                    `(worker likely died after recording the result)`
                );
            }
        }
        /*
         * Now recover the jobs themselves.
         */
        const recoveredJobs = await client.query(`
            UPDATE jobs
            SET status = CASE
                    WHEN attempts > max_retries THEN 'dead'
                    ELSE 'queued'
                END,
                lease_until = NULL,
                lease_token = NULL
            WHERE id = ANY($1::int[])
            RETURNING id, status, attempts
        `, [
            expiredJobs.rows.map(job => job.id)
        ]);

        await client.query("COMMIT");

        return recoveredJobs.rows;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
}