import { pool } from "../db";
import  argon2  from "argon2";
import jwt from "jsonwebtoken";

interface RegisterInput {
    username: string;
    email: string;
    password: string;
}

interface PublicUser {
    id: number;
    username: string;
    email: string;
    created_at: Date;
}

interface LoginInput {
    email: string;
    password: string;
}

export async function registerUser(
    input: RegisterInput
): Promise<PublicUser> {

    const username = input.username.trim();
    const email = input.email.trim().toLowerCase();

    // Hash the password
    const passwordHash = await argon2.hash(input.password);

    // Insert user into database
    const result = await pool.query(
        `INSERT INTO users (username, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id, username, email, created_at`,
        [username, email, passwordHash]
    );

    return result.rows[0] as PublicUser;
}


export async function loginUser(input: LoginInput) {
    
    const email = input.email.trim().toLowerCase();

    // Find user in database
    const result = await pool.query(
        `SELECT id, username, email, password_hash
         FROM users
         WHERE LOWER(email) = $1`,
        [email]
    );

    if (result.rows.length === 0) {
        return null;
    }

    const user = result.rows[0];

    // Verify password
    const isValid = await argon2.verify(
        user.password_hash,
        input.password
    );

    if (!isValid) {
        return null;
    }

    // Get JWT secret
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("JWT_SECRET is not configured");
    }

    // Generate token
    const token = jwt.sign(
        { userId: user.id },
        secret,
        { expiresIn: "24h" }
    );

    return {
        token,
        user: {
            id: user.id,
            username: user.username,
            email: user.email
        }
    };
}