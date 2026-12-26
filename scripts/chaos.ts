import { pool } from "../src/db";
import { execFileSync,spawn,ChildProcess } from "child_process";

type KillEvent = { killAt: number; slot: number; respawnAt: number };

function arg(name:string,fallback:number) : number{
    const position=process.argv.indexOf("--" + name);
    if(position === -1){
        return fallback;
    }
    return Number(process.argv[position+1]);//position after the parameter
}

const SEED=arg("seed",Math.floor(Math.random()*1e9));
const WORKERS =arg("workers",5);
const JOBS = arg("jobs",40);
const KILL_UNTIL_MS=arg("kill-until",60)*1000;

let state = (SEED % 2147483646) + 1;
function rand(): number {
    state = (state * 48271) % 2147483647;
    return state / 2147483647; // between 0 and 1
}

// skip the first few values,they are too small for small seeds
for (let i = 0; i < 10; i++) rand();

function randInt(min: number, max: number): number {
    return min + Math.floor(rand() * (max - min + 1));
}

const startTime = performance.now();
function log(message: string) {
    const seconds = ((performance.now() - startTime) / 1000).toFixed(1);//total time lapse
    console.log(`[+${seconds}s] ${message}`);
}
log(`chaos test : seed=${SEED} workers=${WORKERS} jobs=${JOBS} kill-until=${KILL_UNTIL_MS / 1000}s`);

async function preCheck() {
    //1. worker or reaper running currently ?
    let running="";
    try{
        running=execFileSync("pgrep",["-af","src/(worker|reaper)\\.ts"],{encoding:"utf8"});
    }catch(err:any){
        if(err.status !== 1) {
            throw err;
        }
    }
    if(running){
        throw new Error(`Worker or Reaper currently running : \n ${running}`);
    }

    //2. Any Queued or running jobs.
    const {rows} = await pool.query(
        "SELECT id, status FROM jobs WHERE status IN ('queued', 'running')"    
    );
    if(rows.length>0) {
        throw new Error(`Jobs still queued or running with id : ${rows.map(r=> r.id).join(",")}`);
    }

    // 3. leftover job containers? (docker ps /  then to remove docker rm -f)
    const containers = execFileSync(
        "docker",
        ["ps", "-aq", "--filter", "label=jobs-serivce=true"],
        { encoding: "utf8" }
    ).trim();

    if (containers) {
        throw new Error(`leftover job containers:\n${containers}`);
    }
}

function makePlan():KillEvent[] {
    const plan:KillEvent[]=[];
    const downUntil :number[]=new Array(WORKERS).fill(0);// when Each worker is back. 
    let currtime=randInt(3000,6000); //Time of the first kill 
    
    while(currtime< KILL_UNTIL_MS) {
        const worker=randInt(0,WORKERS-1);//Which worker
        const delay = randInt(1000,3000); //How long did it stay dead? 
        
        //recover workers ,increment counter
        let alive=0;
        for (const backAtTime of downUntil) {
            if (backAtTime <= currtime) alive++;
        }

        const thisOneIsAlive=downUntil[worker]<=currtime;
        if(thisOneIsAlive && alive>1) {
            plan.push({ killAt: currtime, slot: worker, respawnAt: currtime + delay });
            downUntil[worker] = currtime + delay;
        }
        currtime+=randInt(2000,6000);
    }
    return plan;
}


function printPlan(plan: KillEvent[]) {
    console.log(`\nKill plan, kills : (${plan.length} )`);
    for (const e of plan) {
        const kill = (e.killAt / 1000).toFixed(1);
        const back = (e.respawnAt / 1000).toFixed(1);
        console.log(`  at ${kill}s  kill worker ${e.slot}  ->  restart at ${back}s`);
    }
    console.log("");
}

function startProcess(name: string, file: string): ChildProcess {
    const child = spawn("node", ["--import", "tsx", file], {
        env: {
            ...process.env,
            LEASE_SECONDS: "6",
            HEARTBEAT_MS: "2000",
            POLL_MS: "500",
            REAPER_POLL_MS: "1000",
        },
        stdio: "ignore",//STDIN, STDOUT, STDERR: discarded. 
    });

    child.on("exit", (code, signal) => {
        if (signal !== "SIGKILL") log(`PROBLEM-> ${name} stopped by itself (code ${code})`);
    });

    log(`START  ${name} having (pid : ${child.pid})`);
    return child;
}

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));// pauses only the async function that awaits it 
}

async function runPlan(plan: KillEvent[], workers: ChildProcess[]) {
    await Promise.all(plan.map(async (e) => {
        await sleep(e.killAt);
        workers[e.slot].kill("SIGKILL");
        log(`KILL worker : ${e.slot}`);

        await sleep(e.respawnAt - e.killAt);
        workers[e.slot] = startProcess(`worker ${e.slot}`, "src/worker.ts");
    }));
}

async function addJobs(): Promise<number> {
    const project = await pool.query(
        "INSERT INTO projects (name) VALUES ($1) RETURNING id",
        [`chaos-${SEED}`]
    );
    const projectId = project.rows[0].id;

    for (let i = 0; i < JOBS; i++) {
        await pool.query(
            "INSERT INTO jobs (project_id, command,image, max_retries) VALUES ($1, $2, $3,$4)",
            [projectId, `sleep ${randInt(2, 6)}`,"alpine", 10]
        );
    }

    log(`ADDED total : ${JOBS} jobs into (project :${projectId})`);
    return projectId;
}


async function waitForJobs(projectId: number) {
    let lastLeft = -1;
    let lastChange = Date.now();

    while (true) {
        const { rows } = await pool.query(
            "SELECT id, status FROM jobs WHERE project_id = $1 AND status IN ('queued', 'running')",
            [projectId]
        );

        if (rows.length === 0) {
            log("DONE   no jobs left");
            return;
        }

        if (rows.length !== lastLeft) {
            log(`WAIT  jobs left : ${rows.length}`);
            lastLeft = rows.length;
            lastChange = Date.now();
        } else if (Date.now() - lastChange > 30000) {
            console.table(rows);
            throw new Error("FAILED: no progress for 30 seconds period");
        }
        await sleep(1000);
    }
}

async function findRows(title: string, sql: string, projectId: number): Promise<boolean> {
    const { rows } = await pool.query(sql, [projectId]);

    if (rows.length === 0) {
        console.log(`  OK    ${title}`);
        return true;
    }
    console.log(`  FAIL  ${title}`);
    console.table(rows);
    return false;
}

async function verify(projectId: number) {
    console.log(`\nResults (seed ${SEED})`);

    // "job_results of this project" = rows whose job_id is one of these ids
    const myJobs = "SELECT id FROM jobs WHERE project_id = $1";

    const results = [
        await findRows("every job succeeded",
            "SELECT id, status FROM jobs WHERE project_id = $1 AND status <> 'succeeded'",
            projectId),

        await findRows("no running job without a lease",
            `SELECT id FROM jobs WHERE project_id = $1 AND status = 'running'
             AND (lease_token IS NULL OR lease_until IS NULL)`,
            projectId),

        await findRows("no result row still running",
            `SELECT job_id FROM job_results
             WHERE status = 'running' AND job_id IN (${myJobs})`,
            projectId),

        await findRows("attempts matches result rows",
            `SELECT id, attempts FROM jobs
             WHERE project_id = $1 AND attempts <>
               (SELECT COUNT(*) FROM job_results WHERE job_results.job_id = jobs.id)`,
            projectId),

        await findRows("every job has a succeeded row",
            `SELECT id FROM jobs WHERE project_id = $1 AND id NOT IN
               (SELECT job_id FROM job_results WHERE status = 'succeeded')`,
            projectId),
    ];

    const summary = await pool.query(
        `SELECT COUNT(*) AS jobs,
                COUNT(*) FILTER (WHERE attempts > 1) AS retried,
                SUM(attempts) AS total_attempts
         FROM jobs WHERE project_id = $1`,
        [projectId]
    );

    const twice = await pool.query(
        `SELECT job_id, COUNT(*) AS successes FROM job_results
         WHERE status = 'succeeded' AND job_id IN (${myJobs})
         GROUP BY job_id HAVING COUNT(*) > 1`,
        [projectId]
    );

    console.table([{ ...summary.rows[0], succeeded_twice: twice.rows.length }]);


    const passed = results.every(Boolean) && Number(summary.rows[0].jobs) === JOBS;
    console.log(passed ? "PASS" : "FAIL");
    if (!passed) process.exitCode = 1;
}

async function printJobHistory(projectId: number) {
    const { rows } = await pool.query(
        `SELECT job_id,
                COUNT(*) AS attempts,
                COUNT(*) FILTER (WHERE status = 'succeeded') AS successes,
                string_agg(status, ' -> ' ORDER BY attempt_number) AS history
         FROM job_results
         WHERE job_id IN (SELECT id FROM jobs WHERE project_id = $1)
         GROUP BY job_id
         HAVING COUNT(*) > 1
         ORDER BY job_id`,
        [projectId]
    );

    console.log(`\nJobs attempted more than once: ${rows.length}`);
    if (rows.length === 0) return;

    console.table(rows);

    const twice = rows.filter((row) => Number(row.successes) > 1);
    const ids = twice.map((row) => row.job_id).join(", ");
    console.log(`Jobs that succeeded more than once: ${ids || "none"}`);
}

function removeContainers() {
    const ids = execFileSync(
        "docker",
        ["ps", "-aq", "--filter", "label=jobs-service=true"], // same label as preCheck
        { encoding: "utf8" }
    ).trim();

    if (ids) execFileSync("docker", ["rm", "-f", ...ids.split("\n")]);
}

async function main() {
    const children: ChildProcess[] = [];
    const workers: ChildProcess[] = [];

    try {
        await preCheck();
        log("pre-check passed");

        const plan = makePlan();
        printPlan(plan);
        const projectId = await addJobs();  

        children.push(startProcess("reaper", "src/reaper.ts"));
        for (let i = 0; i < WORKERS; i++) {
            workers.push(startProcess(`worker ${i}`, "src/worker.ts"));
        }

        await runPlan(plan, workers);
        log("kill plan finished");
        await waitForJobs(projectId); 
        await printJobHistory(projectId);   
        await verify(projectId);
    } catch (err) {
        console.error(err);
        process.exitCode = 1;
    } finally {
        for (const child of [...children, ...workers]) child.kill("SIGKILL");
        await pool.end();
        removeContainers();
    }
}

main();


