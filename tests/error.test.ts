import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runDockerJob } from "../src/docker";
import { checkNoLeftovers } from "./helpers";

afterEach(checkNoLeftovers);   // runs after every test in this file

test("non-existent image job is rejected with code: 125",async()=>{
    await assert.rejects(runDockerJob("random-image-123","echo hi",2),{code:125});
});

test(" job returns with a particular exit code. ",async()=>{
    await assert.rejects(runDockerJob("ubuntu","exit 5",2),{exitCode:5});
});

test("non-existent command job is rejected with code:127",async()=>{
    await assert.rejects(runDockerJob("ubuntu","bla bla bla",2),{exitCode:127});
});

