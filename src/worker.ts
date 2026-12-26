import { claimJob ,completeJob,failJob,renewLease,updateJobResult,cancelJob} from "./services/jobs";
import { runDockerJob } from "./docker";
import { pool } from "./db";
import { HEARTBEAT_MS,POLL_MS } from "./config";

let isShuttingDown = false;

process.on("SIGINT", () => {
    console.log("\nReceived SIGINT. Shutting down worker...");
    isShuttingDown = true;
});

process.on("SIGTERM", () => {
    console.log("\nReceived SIGTERM. Shutting down worker...");
    isShuttingDown = true;
});


async function startLeaseRenewal(id: number,leaseToken: string,controller: AbortController): Promise<{
    stop: () => void;
    lostLease: () => boolean;
    cancellationRequested: () => boolean;
}> {
    let leaseLost = false;
    let cancellationRequested = false;
    let stopped = false;
    let renewalTimer: ReturnType<typeof setTimeout> | undefined;

    const renew = async (): Promise<void> => {
        if (stopped || leaseLost) {
            return;
        }
        try {
            const renewedJob = await renewLease(id, leaseToken);

            if (!renewedJob) {
                leaseLost = true;
                console.error(`Job ${id}: lease lost`);
                controller.abort();
                return;
            }

            if (renewedJob.cancel_requested) {
                cancellationRequested = true;
                console.log(`Job ${id}: cancellation requested`);
                controller.abort();
                return;
            }

        } catch (error) {
            console.error(`Job ${id}: lease renewal failed`, error);
            leaseLost = true;
            controller.abort();
            return;
        }

        if (!stopped && !leaseLost) {
            renewalTimer = setTimeout(() => {
                void renew();
            }, HEARTBEAT_MS);
        }
    };

    renewalTimer = setTimeout(() => {
        void renew();
    }, HEARTBEAT_MS);

    return {
        stop: () => {
            stopped = true;
            if (renewalTimer !== undefined) {
                clearTimeout(renewalTimer);
            }
        },
        lostLease: () => leaseLost,
        cancellationRequested: () => cancellationRequested
    };
}



async function startWorker() {
    console.log("worker started ");
    try {
        while(!isShuttingDown){
            try{
                const before = performance.now();
                const job = await claimJob();
                if (job) console.log(`CLAIM_MS ${(performance.now() - before).toFixed(2)}`);

                if(!job){
                    if (isShuttingDown) break;

                    console.log("no job available");
                    await new Promise(resolve => setTimeout(resolve, 2000));
                    continue;
                }

                console.log("claimed job : ",job);

                if (!job.lease_token) {
                    throw new Error(`Job ${job.id} was claimed without a lease token`);
                }

                const leaseToken = job.lease_token;
                const controller =  new AbortController();
                const lease = await startLeaseRenewal(job.id,leaseToken,controller); 

                try {
                    const result = await runDockerJob(
                        job.image,
                        job.command,
                        job.timeout_seconds,
                        {signal: controller.signal}
                    );//return the stdout,stderr for checking the results after every step of execution

                    const updatedResult = await updateJobResult(
                        job.id,
                        job.attempts,
                        leaseToken,
                        "succeeded",
                        result.stdout,
                        result.stderr,
                        result.exitCode,
                        null
                    );

                    if (!updatedResult) {
                        throw new Error(
                            `Job ${job.id}: failed to update job result for attempt ${job.attempts}`
                        );
                    }

                    console.log("Job output:", result.stdout);
                    if (lease.lostLease()) {
                        console.warn(
                            `Job ${job.id}: execution finished, but lease ownership was lost.`
                        );
                        continue;
                    }
                    const completedJob = await completeJob(job.id,leaseToken,"succeeded");

                    if (!completedJob) {
                        console.warn(
                            `Job ${job.id}: execution finished, but this worker no longer owns the job.`
                        );
                        continue;
                    }
                    console.log(`Job ${job.id} succeeded`);

                } catch (error) {

                    if (lease.lostLease()) {
                        console.warn(
                            `Job ${job.id}: failure was not recorded because lease ownership was lost.`
                        );
                        continue;
                    }
                    
                    if (lease.cancellationRequested()) {
                        console.log(`Job ${job.id}: execution cancelled`);
                        await updateJobResult(
                            job.id,
                            job.attempts,
                            leaseToken,
                            "cancelled",
                            null,
                            null,
                            null,
                            "Job execution cancelled"
                        );
                        
                        const cancelledJob = await cancelJob(job.id,leaseToken);
                        if (!cancelledJob) {
                            console.warn(
                                `Job ${job.id}: cancellation could not be recorded because this worker no longer owns the job.`
                            );
                            continue;
                        }
                        console.log(`Job ${job.id} is now cancelled`);
                        continue;
                    }
                    
                    console.error(`Job ${job.id} failed:`, error);

                    const dockerError = error as {
                        stdout?: string;
                        stderr?: string;
                        exitCode?: number;
                        message?: string;
                    };

                    const updatedResult = await updateJobResult(
                        job.id,
                        job.attempts,
                        leaseToken,
                        "failed",
                        dockerError.stdout ?? null,
                        dockerError.stderr ?? null,
                        dockerError.exitCode ?? null,
                        dockerError.message ?? null
                    );

                    if (!updatedResult) {
                        throw new Error(
                            `Job ${job.id}: failed to update job result for attempt ${job.attempts}`
                        );
                    }

                    const updatedJob = await failJob(job.id,leaseToken);

                    if (!updatedJob) {
                        console.warn(
                            `Job ${job.id}: failure could not be recorded because this worker no longer owns the job.`
                        );
                        continue;
                    }

                    console.log(`Job ${job.id} is now ${updatedJob?.status}`);
                } finally {
                    lease.stop();
                }

            } catch (error) {
                console.error("worker error :",error);

                await new Promise(resolve=>setTimeout(resolve,POLL_MS));
            }
        }
    } finally {
        console.log("Closing database connections...");
        await pool.end();
        console.log("Worker shutdown complete");
    }
}

startWorker().catch(error => {
    console.log("worker stopped unexpextedlly: ",error);
    process.exitCode=1;
}) ;