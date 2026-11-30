import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { defaultExitTime, defaultReturnTime } from "./scheduleTimes.js";

describe("default schedule times", () => {
  it("uses 06:35 and 12:00 on an ordinary day", () => {
    assert.equal(defaultExitTime("2026-11-30"), "06:35");
    assert.equal(defaultReturnTime("2026-11-30"), "12:00");
  });

  it("uses 07:30 exit and 12:00 return on Sunday", () => {
    assert.equal(defaultExitTime("2026-11-29"), "07:30");
    assert.equal(defaultReturnTime("2026-11-29"), "12:00");
  });

  it("uses 06:35 exit and 11:45 return on Thursday", () => {
    assert.equal(defaultExitTime("2026-11-26"), "06:35");
    assert.equal(defaultReturnTime("2026-11-26"), "11:45");
  });

  it("uses the ordinary times when the date is missing", () => {
    assert.equal(defaultExitTime(""), "06:35");
    assert.equal(defaultReturnTime(undefined), "12:00");
  });
});
