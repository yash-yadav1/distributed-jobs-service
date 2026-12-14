import http from "http";

import { registerUser,loginUser } from "../../services/auth";
import { readJsonBody } from "../../utils/body";
import { sendJson, sendError } from "../../utils/http";
import { isValidString } from "../../utils/validation";


export async function handleAuthRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse
): Promise<boolean> {
    //auth register
    if ( req.method === "POST" &&  req.url === "/auth/register" ) {

        try {
            const data = await readJsonBody(req);
            if (
                !isValidString(data.username) ||  !isValidString(data.email) ||  !isValidString(data.password)
            ) {
                sendError(res, 400, "Username, email and password are required");
                return true;
            }

            const username = data.username.trim();
            const email = data.email.trim();

            if (username.length < 3 || username.length > 30) {
                sendError(res, 400, "Username must be 3-30 characters");
                return true;
            }

            if (
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
            ) {
                sendError(res, 400, "Invalid email address");
                return true;
            }

            if (
                typeof data.password !== "string" ||
                data.password.length < 12 ||
                data.password.length > 128
            ) {
                sendError(res, 400, "Password must be 12-128 characters");
                return true;
            }

            const user = await registerUser({
                username,
                email,
                password: data.password
            });

            sendJson(res, 201, {
                message: "User registered successfully",
                user
            });

        } catch (error) {

            const dbError = error as { code?: string };

            if (dbError.code === "23505") {
                sendError(res, 409, "Email already registered");
                return true;
            }

            console.error("Registration error:", error);

            sendError(res, 500, "Registration failed");
        }

        return true;
    }
    
    // POST /auth/login
    if (req.method === "POST" && req.url === "/auth/login") {

        try {
            const data = await readJsonBody(req);

            if (
                !isValidString(data.email) ||
                !isValidString(data.password)
            ) {
                sendError(res, 400, "Email and password are required");
                return true;
            }

            const result = await loginUser({
                email: data.email,
                password: data.password
            });

            if (!result) {
                sendError(res, 401, "Invalid email or password");
                return true;
            }

            sendJson(res, 200, {
                message: "Login successful",
                ...result
            });

        } catch (error) {
            console.error("Login error:", error);
            sendError(res, 500, "Login failed");
        }

        return true;
    }
    return false;
}