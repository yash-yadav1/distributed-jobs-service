import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runDockerJob } from "../src/docker";
import { checkNoLeftovers } from "./helpers";

afterEach(checkNoLeftovers);   // runs after every test in this file

test("memory limit kills the job with code: 137",async()=>{
    await assert.rejects(
        runDockerJob("python:3.12-alpine",'python -c "x = bytearray(256*1024*1024)"', 30,{ memoryMB: 64}),{exitCode:137}
    );
});

