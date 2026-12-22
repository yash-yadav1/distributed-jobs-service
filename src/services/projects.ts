import { pool } from "../db";

export async function createProject(name: string,userId: number) {
    const result=await pool.query(
        "INSERT INTO projects (name,user_id) VALUES ($1,$2) RETURNING * ",[name,userId]
    );

    return result.rows[0];
}


export async function getProjects (userId: number) {
    const result=await pool.query(
        "SELECT * FROM projects WHERE user_id=$1 ORDER BY id ",[userId]
    );

    return result.rows;
}

export async function getProject(id: number,userId: number) {
    const result=await pool.query (
        "SELECT * FROM projects WHERE id=$1 AND user_id=$2",[id,userId]
    );
    return result.rows[0];
}


export async function updateProject( name : string,id:number ,userId:number) {
    const result=await pool.query(
        "UPDATE projects SET name=$1 WHERE id=$2 AND user_id=$3 RETURNING *",[name,id,userId]
    );
    return result.rows[0];
}