import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runDockerJob } from "../src/docker";
import { checkNoLeftovers } from "./helpers";

afterEach(checkNoLeftovers);

test("pids limit is applied to the container", async () => {
    const result = await runDockerJob(
        "alpine", "cat /sys/fs/cgroup/pids.max", 10, { pidslimit:32 });

    assert.equal(result.stdout.trim(), "32");
});