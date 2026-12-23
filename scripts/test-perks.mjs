import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [perks, game, interactions, ai, render] = await Promise.all([
  read("../src/game/perks.js"),
  read("../src/game/Game.js"),
  read("../src/game/interactions.js"),
  read("../src/game/ai/survivorAI.js"),
  read("../src/game/render.js"),
]);
const runtime = [game, interactions, ai, render].join("\n");
const checks = [];

function auditEffectMap(label, block, exceptions = []) {
  const entries = [...block.matchAll(/^\s*([a-z0-9_]+): \{([^}]*)\},?$/gm)];
  assert.ok(entries.length > 0, label + " effect map should contain entries");
  for (const entry of entries) {
    const id = entry[1];
    const keys = [...entry[2].matchAll(/([A-Za-z]\w*)\s*:/g)].map((m) => m[1]);
    assert.ok(keys.length > 0, label + " perk " + id + " must have at least one mapped effect");
    for (const key of keys) {
      if (exceptions.includes(key)) continue;
      assert.ok(new RegExp("\\b" + key + "\\b").test(runtime), label + " perk " + id + " effect " + key + " must have a gameplay consumer");
    }
    checks.push(label + ": " + id);
  }
}

const survivorBlock = perks.match(/const supportedEffects = \{([\s\S]*?)\n  \};/)?.[1] || "";
const killerBlock = perks.match(/const supportedKillerEffects = \{([\s\S]*?)\n\};/)?.[1] || "";
auditEffectMap("Survivor", survivorBlock, ["deadHard"]);
auditEffectMap("Killer", killerBlock);

assert.match(game, /includes\("dead_hard"\)[\s\S]{0,240}hitProtectionUntil = this\.time \+ 0\.5/, "Dead Hard must grant its timed hit protection");
assert.match(game, /deadHardReadyAt = this\.time \+ 30/, "Dead Hard must enforce its cooldown");
assert.match(ai, /Use nearby pallets and windows against the killer, including pallet saves while a teammate is carried\.[\s\S]{0,180}if \(kk\)/, "AI must consider pallets even while the Killer carries a Survivor");
assert.doesNotMatch(ai, /if \(kk && !killer\.carryingId\)/, "Pallet-save logic must not be disabled during a carry");
assert.match(ai, /crawlTarget[\s\S]{0,1000}navigate\(game, s, crawlTarget\.x, crawlTarget\.y/, "Downed AI must be able to crawl toward a safer pallet/window loop");
checks.push("Dead Hard timing", "AI pallet saves during carry", "Downed AI loop positioning");

console.log("PASS: " + checks.length + " perk/gameplay regression checks");
for (const check of checks) console.log("  ✓ " + check);
