import { test } from "node:test";
import assert from "node:assert/strict";
import { takeToken } from "../src/middleware/rateLimit";

test("allows a burst of 10, then rejects, then refills", () => {
    for (let i = 0; i < 10; i++) assert.equal(takeToken(1, 0), true);
    assert.equal(takeToken(1, 0), false);
    assert.equal(takeToken(1, 1000), true);   // 1 second later: 1 new token
});
