import http from "http";
const MAX_BODY_BYTES =100*1024;// 100 KB

export function readJsonBody (
    req: http.IncomingMessage
) : Promise <Record<string,unknown>> {
    return new Promise((resolve,reject) => {
        const ContentType = (req.headers["content-type"] ??"").toLowerCase();

        if(!ContentType.startsWith("application/json")) {
            reject (new Error("Content-Type must be application/json"));
            return;
        }
        let body ="";
        let size = 0;
        req.on("data", ( chunk:Buffer) => {
            size+=chunk.length;
            if(size > MAX_BODY_BYTES) {
                reject (new Error ("Request body too large"));
                req.destroy();
                return;
            }
            body+=chunk.toString();
        });

        req.on("end",() => {
            try {
                const parsed = JSON.parse(body);

                if(parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
                    reject(new Error ("body must be a JSON object"));
                    return;
                }
                resolve(parsed as Record<string,unknown>);
            } catch {
                reject(new Error("Invalid JSON"));
            }
        });

        req.on("error", () => {
            reject(new Error("Request aborted"));
        });

    });
}