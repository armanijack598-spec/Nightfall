import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const child = spawn(process.execPath, ["scripts/rl-training-bridge.mjs"], {
  cwd: process.cwd(),
  stdio: ["pipe", "pipe", "inherit"],
});
const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
const iterator = lines[Symbol.asyncIterator]();

async function request(payload) {
  child.stdin.write(JSON.stringify(payload) + "\n");
  let timeout;
  let next;
  try {
    next = await Promise.race([
      iterator.next(),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("RL bridge response timed out")), 30000); }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
  assert.equal(next.done, false, "RL bridge exited unexpectedly");
  const result = JSON.parse(next.value);
  assert.ok(!result.error, result.error || "RL bridge returned an error");
  return result;
}

try {
  const reset = await request({ type: "reset", seed: 314159, killerType: "stalker", episodeSeconds: 60 });
  assert.equal(reset.observation.length, 75, "RL observation must match the declared 75-float contract");
  assert.ok(reset.observation.every(Number.isFinite), "RL observation must contain only finite values");
  assert.ok(reset.info.map, "RL episode must use one of Nightfall's authored maps");
  assert.equal(reset.info.rlGeneratorOrder?.length, 7, "RL action slots must map to seven generators");
  assert.equal(new Set(reset.info.rlGeneratorOrder).size, 7, "RL generator action mapping must be a permutation");
  const step = await request({ type: "step", action: 1 });
  assert.equal(step.observation.length, 75, "step observation must retain its shape");
  assert.ok(Number.isFinite(step.reward), "RL reward must be finite");
  assert.ok(step.info.rewardBreakdown && Object.values(step.info.rewardBreakdown).every(Number.isFinite), "step must expose finite reward components");
  assert.ok(step.info.time > reset.info.time, "one RL step must advance the actual game simulation");
  assert.deepEqual(step.info.rlGeneratorOrder, reset.info.rlGeneratorOrder, "generator action mapping must stay stable within an episode");
  assert.ok(Number.isFinite(step.reward), "shaped reward must remain finite");
  assert.ok(step.info.stepTimingsMs && Number.isFinite(step.info.stepTimingsMs.updateLoopMs), "step must expose finite simulation update timing");
  assert.ok(Number.isFinite(step.info.stepTimingsMs.snapshotMs), "step must expose finite observation snapshot timing");
  console.log("PASS: headless Nightfall RL bridge reset/step, observation contract, and simulation clock");
} finally {
  try { child.stdin.write(JSON.stringify({ type: "shutdown" }) + "\n"); } catch {}
  child.stdin.end();
  lines.close();
  if (child.exitCode === null) {
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
  }
  if (child.exitCode === null) child.kill("SIGTERM");
}
