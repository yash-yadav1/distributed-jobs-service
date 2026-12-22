import http from "http";
import { getProjects,getProject,updateProject,createProject } from "../../services/projects";
import { sendJson,sendError } from "../../utils/http";
import { parseId ,isValidString} from "../../utils/validation";
import { readJsonBody } from "../../utils/body";

export async function handleProjectsRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse
): Promise<boolean> {
    const url = req.url ?? "";
    const userId = req.user!.userId;

    //GET projects
    if (req.method === "GET" && url === "/projects") {
        try {
            const projects = await getProjects(userId);

            sendJson(res, 200, projects);
        } catch (error) {
            console.error(error);

            sendError(res, 500, "Database error");
        }

        return true;
    }

    //GET PROJECT /: id 
    if (req.method === "GET" && req.url?.startsWith("/projects/")) {

        const projectId = parseId(req.url?.split("/")[2]);
        if (projectId === null) {
            sendError(res, 400, "Invalid project ID");
            return true;
        }
        
        try {
            const project = await getProject(projectId,userId);

            if (!project) {
                sendError(res,404,"Project not found");
                return true;
            }
            sendJson(res,200,project);

        } catch (error) {
            console.error("DATABASE ERROR:", error);
            sendError(res,500,"DATABASE ERROR");
            
        }
        return true;
    }


    //PATCH project  :id
    if(req.method=="PATCH" && req.url?.startsWith("/projects/") ){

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

        if (!isValidString(data.name)) {
            sendError(res, 400, "Valid project name is required");
            return true;
        }
        
        try {
            const project = await updateProject(data.name,projectId,userId);
            if (!project) {
                sendError(res, 404, "Project not found");
                return true;
            }
            sendJson(res,200,project);

        } catch (error) {
            console.error("Error updating project:", error);
            sendError(res, 500, "Failed to update project");
        }
        return true;
    }


    //POST projects -> to create projects
    if (req.method === "POST" && req.url === "/projects") {

        // read the body: a failure here really is the client's fault
        let data: Awaited<ReturnType<typeof readJsonBody>>;
        try {
            data = await readJsonBody(req);
        } catch {
            sendError(res, 400, "Invalid JSON");
            return true;
        }

        if (!isValidString(data.name)) {
            sendError(res, 400, "Valid project name is required");
            return true;
        }

        try {   
            const project = await createProject(data.name,userId);
            sendJson(res,201,project);

        } catch (error) {
            console.error("DATABASE ERROR:", error);
            sendError(res,500," DATABASE ERROR ");
        }

        return true;
    }    

    return false;
}