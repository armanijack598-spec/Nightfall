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
  console.log("Nightfall command showcase regression tests passed: all 13 commands activate; 12 toggles reset; instant_gens completes and powers all seven generators.");
} finally {
  await vite.close();
}
