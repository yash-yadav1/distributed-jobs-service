import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runDockerJob } from "../src/docker";
import { checkNoLeftovers } from "./helpers";

afterEach(checkNoLeftovers);   // runs after every test in this file

test("cancel stops the job", async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 3000);   // cancel after 3s

    await assert.rejects(
        runDockerJob("ubuntu", "sleep 120", 60, { signal: controller.signal }),
        /cancelled/                               // message must contain this
    );
});
