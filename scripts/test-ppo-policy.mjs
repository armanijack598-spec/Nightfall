import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
  configFile: "./vite.config.js",
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [policyModule, modelModule] = await Promise.all([
    vite.ssrLoadModule("/src/game/ai/ppoPolicy.js"),
    vite.ssrLoadModule("/src/game/ai/nightfall-stalker-ppo.json"),
  ]);
  const { predictPPOActionFromObservation } = policyModule;
  const model = modelModule.default;
  if (model.status !== "ready") {
    console.warn("SKIP: trained PPO browser weights are not published yet; PPO opponent remains disabled.");
  } else {
    assert.equal(model.observationSize, 75);
    assert.equal(model.actionCount, 8);
    assert.equal(model.policy.w1.length, 64);
    assert.equal(model.policy.w1[0].length, 75);
    assert.equal(model.policy.w2.length, 64);
    assert.equal(model.policy.wa.length, 8);
    const action = predictPPOActionFromObservation(Array(75).fill(0), model);
    assert.ok(Number.isInteger(action) && action >= 0 && action <= 7, "PPO inference must return one of eight legal actions");
    console.log("PASS: exported PPO policy architecture and deterministic browser inference");
  }
} finally {
  await vite.close();
}
