import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";

globalThis.navigator ||= { userAgent: "Nightfall command showcase regression tests" };
const appSource = await readFile("src/components/game/GameApp.jsx", "utf8");
const commandBlock = appSource.match(/const SHOWCASE_COMMANDS = \[([\s\S]*?)\n\];/);
assert.ok(commandBlock, "GameApp must define the isolated command showcase");
const commands = [...commandBlock[1].matchAll(/\{ id:"([^"]+)"[^}]*mode:"(survivor|killer)" \}/g)]
  .map((match) => ({ id: match[1], mode: match[2] }));
assert.equal(commands.length, 13, "The showcase must contain all thirteen commands");
assert.equal(new Set(commands.map((command) => command.id)).size, 13, "Showcase command IDs must be unique");

const vite = await createServer({ configFile: "./vite.config.js", optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: "custom" });
try {
  const { Game } = await vite.ssrLoadModule("/src/game/Game.js");
  const expected = [
    "godMode", "speedBoost", "superSpeed", "oneHitDown", "instantActions",
    "fastGens", "noSkillChecks", "revealAll", "revealSurvivors", "noCooldowns",
    "noHookTimer", "longReach", "instantGens",
  ];
  assert.deepEqual(commands.map((command) => command.id), expected, "Showcase order and command IDs must remain stable");

  for (const command of commands) {
    const game = new Game({
      canvas: null,
      config: { mode: command.mode, killerType: "stalker", perks: [], addons: [], killerAddons: [] },
      input: { autoHit: false },
      audio: null,
      settings: { sound: false, debug: false },
      onSnapshot: () => {},
      onEnd: () => {},
    });
    assert.ok(command.id in game.cheats, command.id + " must exist in the game cheat registry");
    game.setCheat(command.id, true);
    assert.equal(game.cheats[command.id], true, command.id + " must activate in an isolated match");
    if (command.id === "instantGens") {
      assert.equal(game.generators.length, 7, "Instant generator command should affect all seven generators");
      assert.equal(game.gensDone, 7, "Instant generator command should complete the objective phase");
      assert.equal(game.powerOn, true, "Instant generator command should power the exit gates");
      assert.ok(game.generators.every((generator) => generator.repaired && generator.progress === 100), "Every generator should be fully completed");
    } else {
      game.setCheat(command.id, false);
      assert.equal(game.cheats[command.id], false, command.id + " must deactivate cleanly");
    }
    game.destroy();
  }
  // Exercise the real Game methods rather than relying only on string assertions.
  const game = new Game({
    canvas: null,
    config: { mode: "survivor", killerType: "stalker", perks: ["dead_hard", "last_resort"], addons: [], killerAddons: [] },
    input: { autoHit: false },
    audio: new Proxy({}, { get: () => () => {} }),
    settings: { sound: false, debug: false },
    onSnapshot: () => {},
    onEnd: () => {},
  });
  try {
    const survivor = game.playerSurvivor;
    const hook = game.hooks[0];
    game.time = 50;
    Object.assign(survivor, { status: "hooked", hookStage: 2, hookTimer: 20, hookId: hook.id, selfUnhookAttempts: 0, nextSelfUnhookAt: 0 });
    hook.survivorId = survivor.id;
    const rescues = survivor.stats.rescued;
    assert.equal(game.attemptSelfUnhook(survivor), true);
    assert.equal(survivor.status, "injured");
    assert.equal(survivor.unhookedAt, game.time);
    assert.equal(hook.survivorId, null);
    assert.equal(survivor.stats.rescued, rescues, "Self-unhook must not count as a teammate rescue");
    assert.equal(game.canDeadHard(survivor, false), false);
    assert.equal(game.activateDeadHard(survivor, true), true);
    assert.equal(survivor.enduranceAvailable, true);
    assert.equal(game.canDeadHard(survivor, true), false, "Dead Hard must respect exhaustion and cooldown");

    Object.assign(survivor, { status: "hooked", hookStage: 2, hookTimer: 0.5, hookId: hook.id, selfUnhookAttempts: 0, nextSelfUnhookAt: 0, lastResortUsed: true });
    hook.survivorId = survivor.id;
    const random = Math.random;
    try {
      Math.random = () => 0.5;
      assert.equal(game.attemptSelfUnhook(survivor), true);
    } finally { Math.random = random; }
    assert.equal(survivor.hookTimer, 0);
    assert.equal(survivor.status, "sacrificed", "A failed last-second attempt must resolve the hook immediately");

    game.powerExitGates();
    assert.equal(game.powerOn, true);
    assert.ok(game.gates.every((gate) => gate.powered));
    assert.ok(game.generators.every((gen) => gen.repaired || gen.blockedPermanently));
    game.endgameCollapse.remaining = 42;
    game.powerExitGates();
    assert.equal(game.endgameCollapse.remaining, 42, "Shared activation must not reset an existing collapse");
  } finally { game.destroy(); }
  console.log("PASS: shared hook release, Dead Hard and idempotent gate transition");
  console.log("Nightfall command showcase regression tests passed: all 13 commands activate; 12 toggles reset; instant_gens completes and powers all seven generators.");
} finally {
  await vite.close();
}
