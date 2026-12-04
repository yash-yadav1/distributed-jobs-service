import http from "http";

export function sendJson (
    res: http.ServerResponse,
    status: number,
    data: unknown
) {
    res.statusCode =status;
    res.setHeader("Content-Type","application/json");
    res.end(JSON.stringify(data));
}

export function sendError (
    res: http.ServerResponse,
    status: number,
    message: string
) {
    sendJson(res,status,{error: message});
}

export function sendText ( 
    res: http.ServerResponse,
    status: number,
    message: string
) {
    res.statusCode =status;
    res.setHeader("Content-Type","application/json");
    res.end(message);
}