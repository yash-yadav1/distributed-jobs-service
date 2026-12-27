import assert from "node:assert/strict";
import { execFileSync } from "child_process";

export function checkNoLeftovers() {
    const left = execFileSync("docker",
        ["ps", "-aq", "--filter", "label=jobs-service=true"], { encoding: "utf8" });
    assert.equal(left.trim(), "", "a container leaked");
}
