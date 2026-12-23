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
assert.match(game, /this\.playerSurvivor\.metaBuildType = "loop"/, "Recorded simulation player must use loop-focused chase AI");
assert.match(game, /config\.perks\.includes\("dead_hard"\)/, "Simulation loadout must include Dead Hard");
assert.match(interactions, /game\.config\?\.simulationAI && s\.isPlayer \? 0\.94/, "Recorded simulation player must hit skill checks reliably");
assert.match(ai, /Use nearby pallets and windows against the killer, including pallet saves while a teammate is carried\.[\s\S]{0,180}if \(kk\)/, "AI must consider pallets even while the Killer carries a Survivor");
assert.doesNotMatch(ai, /if \(kk && !killer\.carryingId\)/, "Pallet-save logic must not be disabled during a carry");
assert.match(ai, /crawlTarget[\s\S]{0,1000}navigate\(game, s, crawlTarget\.x, crawlTarget\.y/, "Downed AI must be able to crawl toward a safer pallet/window loop");
checks.push("Dead Hard timing", "AI pallet saves during carry", "Downed AI loop positioning");
assert.match(ai, /game\.getSurvivorMovementSpeed\(s, true, SURVIVOR_BASE\.runSpeed\)/, "Recorded survivor chase movement must respect Haste and movement modifiers");

assert.ok(perks.includes('id: "last_resort"') && perks.includes("selfUnhookGuaranteed: true"), "Last Resort must grant a guaranteed self-unhook/self-recovery use");
assert.ok(game.includes("attemptSelfUnhook(s)") && game.includes("Math.random() < 0.05"), "Both hook stages must use the 5% self-unhook roll");
assert.ok(ai.includes("game.attemptSelfUnhook(s)"), "AI Survivors must use the shared self-unhook resolver");
assert.ok(game.includes("getSurvivorMovementSpeed(s, running, speed)") && ai.includes("game.getSurvivorMovementSpeed(s, s.status !== \"downed\" && speed >= SURVIVOR_BASE.runSpeed - 0.001, speed)"), "Player and AI Survivors must use the same movement calculation");
assert.ok(game.includes('this.killer.attack.phase === "recover" ? 0.5 : 1') && game.includes('Math.max(hit ? 2.7 : 0,'), "Killer hit recovery must use 50 percent movement for at least 2.7 seconds");
assert.ok(interactions.includes('s.hasteUntil = game.time + 2;') && interactions.includes('s.hasteMult = 1.5;') && interactions.includes('game.applyStatusEffect?.(s, "haste", 2)'), "Survivors must receive 50 percent Haste for two seconds after a hit");
assert.ok(game.includes("allowedSides.includes(entity.kind)") && game.includes("[...this.survivors, this.killer]"), "Timed status effects must be side-validated and expire for both sides");
assert.ok(perks.includes("addon.implemented = !!addonEffects[addon.id]") && perks.includes('"attackCooldown", "attackWindupMult", "moveSpeedMult"'), "Killer add-on implementation flags and advertised modifiers must be wired");
assert.match(perks, /function annotateSideFlags\(item, owner\)/, "Every perk and add-on must receive side-benefit metadata");
assert.match(perks, /item\.effectFlags = effectFlags/, "Each individual effect condition must receive a side flag");
assert.match(perks, /intendedFor: owner, beneficialTo: \[\], harmfulTo: \[\]/, "Unsupported catalogue-only conditions must be explicitly flagged as inactive");
assert.match(perks, /item\.similarPerksOrAddons =/, "Exact/near duplicate effect groups must be surfaced for review");
assert.match(perks, /gauze: \{ selfHealSpeed: 1\.25 \}/, "Gauze must be distinct from Clean Cloth");
assert.match(perks, /lucky_coin: \{ avoidHitChance: 0\.2 \}/, "Lucky Coin must be distinct from Styptic");
assert.match(perks, /safety_net: \{ unhookProtectionTime: 2 \}/, "Safety Net must have a distinct unhook-protection effect");
assert.match(perks, /mods\.unhookProtectionTime = Math\.max\(mods\.unhookProtectionTime, e\.unhookProtectionTime \?\? 0\)/, "Unhook protection perk effects must be aggregated");
assert.match(interactions, /target\.mods\?\.unhookProtectionTime/, "AI survivors must receive perk-based unhook protection");
assert.ok(game.includes("if (!st.didHit)") && game.includes("k.attack.timer = 0.9") && game.includes("k.abilityCooldown = Math.max(k.abilityCooldown || 0, 0.9)"), "Missed Stalker dash must apply a recovery slow and weapon cooldown");
assert.ok(game.includes("k.sporeWindup < 0.45") && game.includes("const regenRate = k.sporeRecharging ? 12.5 : 8"), "Infector must charge before infecting and passively regenerate unused tank charge");
assert.ok(game.includes("sporeWindup > 0 || this.sporeStream") && game.includes("? 0.82 : 1"), "Infector must move slower while charging or using Spore Stream");
assert.ok(render.includes('"CHARGING"') && render.includes('game.killer.action?.type === "close_hatch"') && render.includes('game.killer.action?.type === "kick_gen"') && render.includes('k.action?.type === "hook"'), "Charge-up, hatch, generator-kick and hook animations must be rendered");
assert.ok(interactions.includes("s.hookAnimationUntil = game.time + 0.85"), "Hook placement must trigger a Survivor animation");
checks.push("Missed Stalker dash recovery", "Infector charge-up and passive regeneration", "Infector channel slowdown", "hook/hatch/generator/dash animations");
checks.push("Last Resort", "5% self-unhook on both stages", "shared player/AI movement", "Killer attack recovery slow", "50 percent post-hit Haste for two seconds", "timed side-validated status effects", "killer add-on modifier coverage");

console.log("PASS: " + checks.length + " perk/gameplay regression checks");
for (const check of checks) console.log("  ✓ " + check);
