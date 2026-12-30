console.log("hello world");

import "dotenv/config";
import http from "http";


import { handleJobsRoute } from "./api/routes/jobs.routes";
import { handleProjectsRoute } from "./api/routes/projects.routes";
import { handleAuthRoute } from "./api/routes/auth.routes";
import { sendError } from "./utils/http";
import { authenticateToken } from "./middleware/auth.middleware";
import { allowRequest } from "./middleware/rateLimit";

const server=http.createServer(async (req,res)=>{
    

    try {
        // public routes: register and login
        if (await handleAuthRoute(req, res)) {
            return;
        }

        // everything below needs a valid token;
        // authenticateToken sends the 401 itself when it returns false
        if(!authenticateToken(req,res)) {
            return;
        } 

        if (!(await allowRequest(req.user!.userId))) {
            res.setHeader("Retry-After", "1");
            sendError(res, 429, "Too many requests");
            return;
        }
        
        if (await handleJobsRoute(req,res) ) {
            return;
        }
        
        if (await handleProjectsRoute(req,res) ) {
            return;
        }

        res.statusCode = 404;
        res.end("Not Found");
    }catch(error) {
        console.error("Unhandled request error:", error);
        if (!res.headersSent) {
            sendError(res, 500, "Internal server error");
        }
    }

});

server.listen(Number(process.env.PORT ?? 3000));