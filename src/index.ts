console.log("hello world");

import http from "http";


import { handleJobsRoute } from "./api/routes/jobs.routes";
import { handleProjectsRoute } from "./api/routes/projects.routes";
import { handleAuthRoute } from "./api/routes/auth.routes";
import "dotenv/config";

const server=http.createServer(async (req,res)=>{

    if (await handleAuthRoute(req, res)) {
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
    
});

server.listen(3000);