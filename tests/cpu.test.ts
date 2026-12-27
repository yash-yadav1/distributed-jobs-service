import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runDockerJob } from "../src/docker";
import { checkNoLeftovers } from "./helpers";

afterEach(checkNoLeftovers);

test("CPU limit is applied to the container", async () => {
    const result = await runDockerJob(
        "alpine", "cat /sys/fs/cgroup/cpu.max", 10, { cpus: 0.5 });

    assert.equal(result.stdout.trim(), "50000 100000");
});
