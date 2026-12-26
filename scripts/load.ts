import { pool } from "../src/db";
import { spawn, ChildProcess } from "child_process";
import { createInterface } from "readline";

function arg(name: string, fallback: number): number {
    const position = process.argv.indexOf("--" + name);
    return position === -1 ? fallback : Number(process.argv[position + 1]);
}
const WORKERS = arg("workers", 1);
const JOBS = arg("jobs", 100);
const claimTimes: number[] = [];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function startWorker(): ChildProcess {
    const child = spawn("node", ["--import", "tsx", "src/worker.ts"], {
        env: { ...process.env, POLL_MS: "100" },
        stdio: ["ignore", "pipe", "inherit"], // read output, show errors
    });
    createInterface({ input: child.stdout! }).on("line", (line) => {
        if (line.startsWith("CLAIM_MS")) claimTimes.push(Number(line.split(" ")[1]));
    });
    return child;
}

async function main() {
    const workers: ChildProcess[] = [];
    try {
        const busy = await pool.query("SELECT id FROM jobs WHERE status IN ('queued', 'running')");
        if (busy.rows.length > 0) throw new Error("clear old queued/running jobs first");

        const project = await pool.query(
            "INSERT INTO projects (name) VALUES ($1) RETURNING id", [`load-${WORKERS}`]);
        const id = project.rows[0].id;

        await pool.query(
            `INSERT INTO jobs (project_id, command, image, max_retries)
             SELECT $1, 'true', 'alpine', 3 FROM generate_series(1, $2::int)`, [id, JOBS]);

        for (let i = 0; i < WORKERS; i++) workers.push(startWorker());

        const deadline = Date.now() + 10 * 60 * 1000;
        while ((await pool.query(
            "SELECT 1 FROM jobs WHERE project_id = $1 AND status IN ('queued', 'running')", [id]
        )).rows.length > 0) {
            if (Date.now() > deadline) throw new Error("timed out");
            await sleep(500);
        }

        const { rows } = await pool.query(
            `SELECT COUNT(*) FILTER (WHERE status = 'succeeded') AS succeeded,
                    EXTRACT(EPOCH FROM MAX(finished_at) - MIN(started_at)) AS seconds
             FROM job_results WHERE job_id IN (SELECT id FROM jobs WHERE project_id = $1)`, [id]);

        claimTimes.sort((a, b) => a - b);
        console.table([{
            workers: WORKERS,
            jobs: JOBS,
            succeeded: Number(rows[0].succeeded),
            jobs_per_min: Math.round((Number(rows[0].succeeded) / Number(rows[0].seconds)) * 60),
            p95_claim_ms: claimTimes[Math.ceil(claimTimes.length * 0.95) - 1],
        }]);
    } catch (err) {
        console.error(err);
        process.exitCode = 1;
    } finally {
        workers.forEach((w) => w.kill("SIGKILL"));
        await pool.end();
    }
}

main();
