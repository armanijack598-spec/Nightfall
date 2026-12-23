import assert from "node:assert/strict";
import { createServer } from "vite";

globalThis.navigator ||= { userAgent: "Nightfall CI simulation" };
const vite = await createServer({ configFile: "./vite.config.js", server: { middlewareMode: true }, appType: "custom" });
const { Game } = await vite.ssrLoadModule("/src/game/Game.js");
const STEP = 1 / 30;
const MATCHES = 20;
const MAX_SECONDS = 240;
const killerTypes = ["stalker", "trapper", "infector"];
const results = [];
const audio = new Proxy({}, { get: (_target, key) => key === "ctx" || key === "ambientNodes" ? null : () => {} });
const input = new Proxy({}, {
  get: (_target, key) => {
    if (key === "aimDirection") return undefined;
    if (key === "autoHit") return false;
    if (key === "isHeld" || key === "wasPressed" || key === "consumePress") return () => false;
    return false;
  }
});

for (let i = 0; i < MATCHES; i++) {
  const mode = i % 2 === 0 ? "survivor" : "killer";
  const killerType = killerTypes[i % killerTypes.length];
  const started = performance.now();
  const game = new Game({
    canvas: null,
    config: { mode, killerType, perks: [], addons: [], killerAddons: [] },
    input,
    audio,
    settings: { sound: false, debug: false },
    onSnapshot: () => {},
    onEnd: () => {},
  });
  assert.equal(game.survivors.length, 4, "Each match should create four Survivors");
  assert.ok(game.killer, "Each match should create a Killer");
  assert.equal(game.generators.length, 7, "Each match should create seven generators");
  assert.ok(game.pallets.length >= 6, "Each match should create a playable pallet layout");
  assert.ok(game.windows.length >= 4, "Each match should create windows");

  let steps = 0;
  const maxSteps = Math.ceil(MAX_SECONDS / STEP);
  while (!game.ended && steps < maxSteps) {
    game.update(STEP);
    steps++;
  }

  const result = game.result;
  const row = {
    match: i + 1,
    mode,
    killer: killerType,
    ended: game.ended,
    outcome: result?.playerOutcome || "simulation-timeout",
    winner: result?.winner || "none",
    simulatedSeconds: Number((steps * STEP).toFixed(1)),
    generatorsCompleted: game.gensDone,
    kills: game.survivors.filter((s) => s.status === "sacrificed").length,
    escapes: game.survivors.filter((s) => s.status === "escaped").length,
    runtimeMs: Math.round(performance.now() - started),
  };
  results.push(row);
  game.destroy();
  console.log(JSON.stringify(row));
}

const totalRuntime = results.reduce((sum, row) => sum + row.runtimeMs, 0);
const completed = results.filter((row) => row.ended).length;
const report = [
  "# Nightfall automated match report",
  "",
  `- Matches simulated: ${MATCHES}`,
  `- Matches reaching a normal end state: ${completed}/${MATCHES}`,
  `- Simulation time limit: ${MAX_SECONDS}s per match`,
  `- Total runner time: ${(totalRuntime / 1000).toFixed(1)}s`,
  "",
  "| # | Mode | Killer | Result | Gens | Kills | Escapes | Sim time | Runtime |",
  "|---:|---|---|---|---:|---:|---:|---:|---:|",
  ...results.map((r) => `| ${r.match} | ${r.mode} | ${r.killer} | ${r.outcome} | ${r.generatorsCompleted} | ${r.kills} | ${r.escapes} | ${r.simulatedSeconds}s | ${r.runtimeMs}ms |`),
  "",
  "A timeout is recorded as a diagnostic result, not counted as a normal game completion.",
].join("\n");
console.log("\n" + report);
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFile } = await import("node:fs/promises");
  await appendFile(process.env.GITHUB_STEP_SUMMARY, report + "\n");
}
assert.equal(results.length, MATCHES, "All 20 match records must be generated");
await vite.close();
