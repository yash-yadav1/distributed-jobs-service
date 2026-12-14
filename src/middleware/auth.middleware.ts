import http from "http";
import jwt from "jsonwebtoken";
import { sendError } from "../utils/http";

export function authenticateToken(
    req: http.IncomingMessage,
    res: http.ServerResponse
): boolean {

    // 1. Get authorization header
    const authHeader = req.headers.authorization;

    // 2. Check whether token exists
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        sendError(res, 401, "Authentication token required");
        return false;
    }

    // 3. Extract token
    const token = authHeader.split(" ")[1];

    if (!token) {
        sendError(res, 401, "Invalid authorization header");
        return false;
    }

    // 4. Get JWT secret
    const secret = process.env.JWT_SECRET;

    if (!secret) {
        throw new Error("JWT_SECRET is not configured");
    }

    try {
        // 5. Verify token
        const decoded = jwt.verify(token, secret, {
            algorithms: ["HS256"]
        });

        // 6. Validate payload
        if (typeof decoded === "string") {
            sendError(res, 401, "Invalid token payload");
            return false;
        }

        const payload = decoded as jwt.JwtPayload & {
            userId?: unknown;
        };

        if (
            typeof payload.userId !== "number" ||
            !Number.isSafeInteger(payload.userId) ||
            payload.userId <= 0
        ) {
            sendError(res, 401, "Invalid token payload");
            return false;
        }

        // 7. Attach authenticated user to request
        req.user = {
            userId: payload.userId
        };

        return true;

    } catch {
        sendError(res, 401, "Invalid or expired token");
        return false;
    }
}