import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runDockerJob } from "../src/docker";
import { checkNoLeftovers } from "./helpers";

afterEach(checkNoLeftovers);   // runs after every test in this file

test("timeout stops the job ",async()=>{
    await assert.rejects(runDockerJob("ubuntu", "sleep 100",2),/timed out/);
});

test("timeout of 0 is rejected ",async()=>{
    await assert.rejects(runDockerJob("ubuntu", "echo hello",0));
});

