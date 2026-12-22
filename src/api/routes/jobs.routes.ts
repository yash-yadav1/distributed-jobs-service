import http from "http";

import { getJobs,getJob,updateJobStatus ,getJobsByProject,requestJobCancellation,createJob} from "../../services/jobs";
import { sendJson, sendError } from "../../utils/http";
import { parseId,isValidJobStatus,isValidString } from "../../utils/validation";
import { readJsonBody } from "../../utils/body";

export async function handleJobsRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse
): Promise<boolean> {

    const url = req.url ?? "";
    const userId = req.user!.userId;
    //get :jobs
    if (req.method === "GET" && url === "/jobs") {
        try {
            const jobs = await getJobs(userId);

            sendJson(res, 200, jobs);
        } catch (error) {
            console.error(error);

            sendError(res, 500, "Database error");
        }

        return true;
    }
    // GET /jobs/:id
    if (req.method === "GET" && req.url?.startsWith("/jobs/")) {

        const jobId = parseId(req.url.split("/")[2]);
        if (jobId === null) {
            sendError(res, 400, "Invalid job ID");
            return true;
        }

        try {
            const job = await getJob(jobId,userId);
            if (!job) {
                sendError(res, 404, "Job not found");
                return true;
            }
           sendJson(res, 200, job);

        } catch (error) {
            console.error("DATABASE ERROR:", error);
            sendError(res, 500, "Database error");
        }
        return true;
    }

    //GET /jobs/project : id
    if(req.method === "GET" && req.url?.startsWith("/projects/") && req.url?.endsWith("/jobs") ) {
        const projectId = parseId(req.url?.split("/")[2]);

        if (projectId === null) {
            sendError(res, 400, "Invalid project ID");
            return true;
        }

        try {
            const jobs = await getJobsByProject(projectId,userId);
            sendJson(res,200,jobs);

        } catch (error) {
            console.error("DATABASE ERROR : ", error);
            sendError(res,500,"DATABASE ERROR");
        }
        return true;
    }

    // PATCH /jobs/:id
    if (req.method === "PATCH" && req.url?.startsWith("/jobs/")) {

        const jobId = parseId(req.url.split("/")[2]);
        if (jobId === null) {
            sendError(res, 400, "Invalid job ID");
            return true;
        }

        // read the body: a failure here really is the client's fault
        let data: Awaited<ReturnType<typeof readJsonBody>>;
        try {
            data = await readJsonBody(req);
        } catch {
            sendError(res, 400, "Invalid JSON");
            return true;
        }


        try {
            if (!isValidJobStatus(data.status)) {
                sendError(res, 400, "Invalid job status");
                return true;
            }
            const result = await updateJobStatus(
                data.status
                ,jobId
                ,userId
            );
            if (result.error) {
                sendError(
                    res,
                    result.error === "Job not found" ? 404 : 400,
                    result.error
                );
                return true;
            }
            sendJson(res, 200, result.job);

        } catch (error) {
            console.error("Error updating job:", error);
            sendError(res, 500, "Failed to update job");
        }
        return true;
    }

    
    //POST /projects/:id/jobs  
    // Create a new job inside a project
    if (req.method === "POST" && /^\/projects\/\d+\/jobs$/.test(url) ) {

        const projectId = parseId(req.url?.split("/")[2]);
        if (projectId === null) {
            sendError(res, 400, "Invalid project ID");
            return true;
        }


        // read the body: a failure here really is the client's fault
        let data: Awaited<ReturnType<typeof readJsonBody>>;
        try {
            data = await readJsonBody(req);
        } catch {
            sendError(res, 400, "Invalid JSON");
            return true;
        }

        // validate: no try needed, these are plain checks
        if (!isValidString(data.command) || !isValidString(data.image)) {
            sendError(res, 400, "Valid command and image are required");
            return true;
        }

        //idempotency key checks
        const rawKey = req.headers["idempotency-key"];
        let idempotencykey: string | null = null;
        if (rawKey !== undefined) {
            if (typeof rawKey !== "string" || rawKey.length === 0 || rawKey.length > 255) {
                sendError(res, 400, "Invalid Idempotency-Key");
                return true;
            }
            idempotencykey = rawKey;
        }

        try{
            const result = await createJob(projectId,data.command,data.image,userId,idempotencykey);
            if ("error" in result) {
                if (result.error === "not_found") {
                    sendError(res, 404, "Project not found");
                } else {
                    sendError(res, 409, "Idempotency key reused with a different request");
                }
                return true;
            }

            sendJson(res, result.created ? 201 : 200, result.job);

        }catch(error) {
            console.error("Error creating job:", error);
            sendError(res, 500, "Failed to create job");
        }
        return true;
    }   

    //cancel  post : / job:id
    if (req.method === "POST" && /^\/jobs\/[^/]+\/cancel$/.test(url) ) {
        
        const jobId = parseId(req.url?.split("/")[2]);
        if (jobId === null) {
            sendError(res, 400, "Invalid job ID");
            return true;
        }

        try {
            const job = await requestJobCancellation(jobId,userId);
            if (!job) {
                sendError(res, 404, "Job not found or cannot be cancelled");
                return true;
            }

            if (job.status === "cancelled") {
                sendJson(res, 200, {message: "Job cancelled" ,job} );
                return true;
            }

            sendJson(res, 202, {message: "Cancellation requested", job} );

        } catch (error) {
            console.error("Error cancelling job:", error);
            sendError(res,500," Failed to cancel job ");
        }
        return true;
    }
    return false;
}