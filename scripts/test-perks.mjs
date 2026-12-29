import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [perks, game, interactions, ai, render, killerAI, gameApp, recorder, audio] = await Promise.all([
  read("../src/game/perks.js"),
  read("../src/game/Game.js"),
  read("../src/game/interactions.js"),
  read("../src/game/ai/survivorAI.js"),
  read("../src/game/render.js"),
  read("../src/game/ai/killerAI.js"),
  read("../src/components/game/GameApp.jsx"),
  read("./record-gameplay.mjs"),
  read("../src/game/audio.js"),
]);
const menu = await read("../src/components/game/MenuScreen.jsx");
const bridge = await read("./rl-training-bridge.mjs");
const sourceCatalogue = JSON.parse(await read("../src/game/sourceCatalogue.json"));
const authoredMaps = await read("../src/game/authoredMaps.js");
const objectiveSearch = await read("../src/game/ai/objectiveSearch.js");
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

assert.match(perks, /dead_hard: \{ description:[^\n]*implemented: true, effects: \{ deadHard: true \} \}/, "Dead Hard must be marked implemented with its actual perk modifier");
assert.match(game, /canDeadHard\(s, running\)[\s\S]{0,1000}enduranceAvailable = true[\s\S]{0,220}applyStatusEffect\(s, "exhausted", 40\)/, "Dead Hard must require an injured recently-unhooked runner and grant Endurance plus Exhausted");
assert.match(game, /deadHardReadyAt = this\.time \+ 40/, "Dead Hard must enforce its 40-second Exhausted window");
assert.match(interactions, /target\.unhookedAt = game\.time/, "Unhook timing must be recorded for Dead Hard");
assert.match(game, /this\.playerSurvivor\.metaBuildType = "loop"/, "Recorded simulation player must use loop-focused chase AI");
assert.match(game, /config\.perks\.includes\("dead_hard"\)/, "Simulation loadout must include Dead Hard");
assert.match(interactions, /game\.config\?\.simulationAI && s\.isPlayer \? 0\.94/, "Recorded simulation player must hit skill checks reliably");
assert.match(ai, /Use nearby pallets and windows against the killer, including pallet saves while a teammate is carried\.[\s\S]{0,180}if \(kk\)/, "AI must consider pallets even while the Killer carries a Survivor");
assert.doesNotMatch(ai, /if \(kk && !killer\.carryingId\)/, "Pallet-save logic must not be disabled during a carry");
assert.match(ai, /crawlTarget[\s\S]{0,1000}navigate\(game, s, crawlTarget\.x, crawlTarget\.y/, "Downed AI must be able to crawl toward a safer pallet/window loop");
assert.ok(ai.includes("game.activateDeadHard(s, movingToEvade)") && game.includes("this.activateDeadHard(s, this.input.isHeld(\"run\"))"), "Human and AI abilities must share Dead Hard activation");
assert.ok(game.includes("I.rescueSurvivor(this, null, s)") && game.includes("if (s.hookTimer === 0) this.sacrificeSurvivor"), "Self-unhook must share release effects and resolve expiry immediately");
assert.ok(game.includes("if (secondaryPressed) this.attemptSelfUnhook(s)") && game.includes("if (primaryPressed)"), "Struggle and self-unhook must have separate inputs");
assert.ok(game.includes("gen.progress >= gen.kickRepairUnlockProgress") && game.includes("g.progress + 5"), "Repairing five points must unlock generator kicks");
assert.ok(ai.includes("game.updateCarryEscape(s, dt, true)") && game.includes("this.updateCarryEscape(s, dt, interactHeld)"), "Human and AI carry escape must use the same rules");
assert.ok(!/game\.gensDone\s*>=\s*5/.test(ai + killerAI) && game.includes("powerExitGates()"), "Gate AI must use actual power state");
assert.ok(game.includes("this.activatePlayerPerk(s, selected[0])") && game.includes("abilityReady: this.playerPerkState"), "Active survivor abilities need separate input and readiness");
assert.ok(game.includes("this.update(FIXED_STEP);\n        if (this.input?.endFrame) this.input.endFrame();"), "Preserve input until the fixed simulation step runs");
assert.ok(render.includes("ARENA_MATERIALS") && render.includes("workPulse"), "Authored arenas should have distinct cached materials and activity animation");
checks.push("Dead Hard timing", "AI pallet saves during carry", "Downed AI loop positioning");
assert.match(ai, /const evadeSpeed = \(\) => SURVIVOR_BASE\.runSpeed/, "Chase navigation must pass base speed so movement modifiers are applied only once");

assert.ok(perks.includes('originalEntry("last_resort"') && !perks.includes("selfUnhookGuaranteed"), "Last Resort must use its redesigned timer extension, not the retired guaranteed escape");
assert.ok(game.includes("attemptSelfUnhook(s)") && game.includes("s.hookStage !== 2") && game.includes("(s.selfUnhookAttempts || 0) >= 3") && game.includes("Math.random() < 0.02"), "Ordinary self-unhook must allow three 2% attempts during the second Hook Stage only");
assert.ok(game.includes("/3 used, 2% chance each") && game.includes("First stage — wait for a teammate to unhook you."), "Hook prompts must explain three second-stage 2% attempts and first-stage rescue-only rules");
assert.ok(game.includes("s.hookTimer = Math.max(0, s.hookTimer - 1.5)"), "Each failed self-unhook attempt must reduce the hook timer by 1.5 seconds");
assert.ok(game.includes("s.selfUnhookSuccesses = (s.selfUnhookSuccesses || 0) + 1") && game.includes("s.selfUnhookFailures = (s.selfUnhookFailures || 0) + 1"), "Self-unhook successes and failures must be counted separately");
assert.ok(bridge.includes("selfUnhookAttempts: game.survivors.reduce") && bridge.includes("selfUnhookSuccesses: game.survivors.reduce") && bridge.includes("selfUnhookFailures: game.survivors.reduce"), "Simulation reports must expose self-unhook attempt, success, and failure totals");
assert.ok(ai.includes("game.attemptSelfUnhook(s)") && ai.includes("s.hookStage === 2") && ai.includes("(s.selfUnhookAttempts || 0) < 3") && ai.includes("(!s.isPlayer || game.config?.simulationAI)"), "AI Survivors must use up to three second-stage self-unhook attempts");
assert.ok(game.includes("speed = this.getSurvivorMovementSpeed(s, running);") && game.includes("getSurvivorMovementSpeed(s, running = true, baseOverride = null)") && ai.includes("game.getSurvivorMovementSpeed(s, s.status !== \"downed\" && speed >= SURVIVOR_BASE.runSpeed - 0.001, speed)"), "Player and AI Survivors must use the same movement calculation");
assert.ok(game.includes('hit ? 2.7 * (mods.attackRecoveryHit || 1) * saveBestRecovery : 1.5 * (mods.attackRecoveryMiss || 1)') && game.includes('recoveryMinSpeed = hit ? 0.125 : 0.25') && game.includes('smooth(progress / 0.25)'), "Basic attacks must use DBD 2.7s/1.5s cooldowns, Relentless modifiers and the hit/miss recovery curves");
assert.ok(game.includes("rushRecharges.push") && game.includes("this.rushCharges(k) <= 0") && game.includes("ab.turnRate * dt") && game.includes("if (!st.mobilityOnly)"), "Shadow Rush must use limited steering, independent charges and non-attacking mobility");
assert.ok(game.includes('st.didHit ? 2.7 : 1.5') && game.includes('recoveryMinSpeed = st.didHit ? 0.125 : 0.25'), "Stalker special dash must use the matching hit/miss recovery profile");
assert.ok(interactions.includes('s.hasteUntil = game.time + 1.8;') && interactions.includes('s.hasteMult = 1.5;') && interactions.includes('game.applyStatusEffect?.(s, "haste", 1.8)'), "Survivors must receive 50 percent Haste for 1.8 seconds after a hit");
assert.ok(game.includes("allowedSides.includes(entity.kind)") && game.includes("[...this.survivors, this.killer]"), "Timed status effects must be side-validated and expire for both sides");
assert.ok(perks.includes("addon.implemented = !!addonEffects[addon.id]") && perks.includes('"attackCooldown", "attackWindupMult", "moveSpeedMult"'), "Killer add-on implementation flags and advertised modifiers must be wired");
assert.doesNotMatch(perks, /ownerEffectIsBeneficial|beneficialTo|harmfulTo|sideFlags|effectFlags/, "Perks and add-ons must not classify effects as positive or negative");
assert.doesNotMatch(menu, /Positive Effect|Negative Effect|effectTone|beneficial|harmful/, "Effect descriptions must be displayed evenly without polarity groups");
assert.match(menu, /<div className="space-y-2">[\s\S]{0,300}lines\.map/, "All effect lines must use one evenly spaced display group");
assert.match(game, /d > effectiveReach \|\| !hasLOS\(this\.map, k\.x, k\.y, s\.x, s\.y\)/, "Basic attacks must not hit through walls");
assert.match(game, /I\.dist\(k\.x, k\.y, s\.x, s\.y\)[\s\S]{0,150}pathClear\(this\.map, k\.x, k\.y, s\.x, s\.y,/, "Special attacks must also respect walls");
assert.match(game, /removalStations \|\| \[\]\)\.slice\(0, 4\)/, "Infector must use no more than four fixed removal stations");
assert.match(killerAI, /function hasDirectRoute[\s\S]{0,700}pathClear\(game\.map, k\.x, k\.y, tx, ty, opts\)/, "Killer AI must cache direct-route clearance and line of sight");
assert.match(killerAI, /visible && hasDirectRoute\(game, k, target\.x, target\.y, dt\)/, "Chase steering must reuse the cached direct-route check");
assert.match(perks, /item\.similarPerksOrAddons =/, "Exact/near duplicate effect groups must be surfaced for review");
assert.match(perks, /gauze: \{ selfHealSpeed: 1\.25 \}/, "Gauze must be distinct from Clean Cloth");
assert.match(perks, /lucky_coin: \{ avoidHitChance: 0\.2 \}/, "Lucky Coin must be distinct from Styptic");
assert.match(perks, /originalEntry\(perk.id, perk.name, "survivor"/, "Original catalogue perks must use the shared rule registry");
assert.match(perks, /mods\.unhookProtectionTime \+= e\.unhookProtectionTime \?\? 0/, "Additional unhook protection must stack with the base protection");
assert.match(perks, /unhookEnduranceTime: 10, unhookHaste: 1\.1, unhookHasteTime: 10/, "Borrowed Time must grant ten seconds of Endurance and ten percent Haste");
assert.match(interactions, /target\.enduranceUntil = game\.time \+ targetMods\.unhookEnduranceTime[\s\S]{0,100}target\.enduranceAvailable = true/, "Borrowed Time Endurance must arm on unhook");
assert.match(interactions, /if \(s\.enduranceAvailable && game\.time < \(s\.enduranceUntil \|\| 0\)\)[\s\S]{0,650}s\.enduranceAvailable = false/, "Endurance must absorb one hit during its active window");
assert.match(interactions, /targetMods\.unhookHaste > 1 \? targetMods\.unhookHaste : 1\.18/, "Borrowed Time must apply its Haste modifier after unhook");
assert.match(interactions, /const targetMods = getMods\(game, target\)[\s\S]{0,650}target\.unhookProtectionUntil = game\.time \+ protectionTime/, "Player and AI survivors must use their own perk modifiers for unhook protection");
assert.match(killerAI, /function checkWindowVault[\s\S]{0,2200}startVault\(game,k,"window",best\.w\)/, "Killer AI must be able to vault windows to follow a survivor");
assert.match(killerAI, /moveToward\(game,k,best\.approach\.x,best\.approach\.y/, "Killer AI must path to the correct side of a window before vaulting");
assert.match(killerAI, /baseChaseDistance = 18 \* 28[\s\S]{0,700}lostLOSFor >= 8/, "Killer chase termination must use state-aware DBD distance and sight thresholds");
assert.match(ai, /DBD_CHASE_END_DISTANCE = 18 \* DBD_UNITS_PER_METER[\s\S]{0,120}DBD_LOST_SIGHT_SECONDS = 8/, "Survivor AI must clear stale killer knowledge using DBD chase rules");
assert.match(interactions, /s\.inLockerSince = game\.time/, "Locker entry must timestamp the start of the five-second chase-break window");
assert.match(killerAI, /target\.inLockerSince \|\| time\) >= 5/, "Killer AI must honor the five-second locker chase break");
assert.match(authoredMaps, /"long_wall"[\s\S]*?"jungle_gym"/, "Handcrafted maps must define varied chase-loop families");
assert.match(authoredMaps, /function validPallet/, "Pallet placement must validate two-wall support geometry");
assert.match(authoredMaps, /function validWindow/, "Window placement must validate a single supported wall opening");
assert.match(authoredMaps, /decorations:\(base\.decorations\|\|\[\]\)/, "Handcrafted maps must carry fixed scenery anchors");
assert.match(render, /Authored, non-colliding scenery/, "Map scenery must remain visual-only and not alter collision geometry");
assert.match(objectiveSearch, /const indices=ys\.length>=3\?\[0,Math\.floor\(\(ys\.length-1\)\/2\),ys\.length-1\]/, "Gate discovery must sweep three spaced sockets per side instead of every candidate");
assert.match(killerAI, /No fresh generator clue\? Continue a map-wide sweep[\s\S]{0,500}nextSearchPoint\(game,k,ai,"generators",null,game\.getPathOpts\(\)\)[\s\S]{0,180}type:"scout"/, "Killer patrol must continue scouting unvisited map-wide generator zones when no clue is available");
assert.match(gameApp, /mode: "survivor", killerType: "trapper", simulationBalance: "survivor_favored"[\s\S]{0,300}mode: "survivor", killerType: "stalker", simulationBalance: "killer_favored"[\s\S]{0,200}mode: "killer", killerType: "stalker"[\s\S]{0,100}mode: "killer", killerType: "trapper"[\s\S]{0,100}mode: "killer", killerType: "infector"/, "Recorder plan must include a survivor win/loss attempt followed by each Killer once");
assert.doesNotMatch(recorder, /expectedOutcomes|MAX_ATTEMPTS|retrying for|honest_terminal|recorder_timeout/, "Gameplay recording must not impose outcome requirements, retries, or forced match endings");
assert.match(recorder, /MODE_ARG[\s\S]*efficient[\s\S]*quality/, "Recorder must expose efficient and quality capture modes");
assert.ok(recorder.includes('"pad=ceil(iw/2)*2:ceil(ih/2)*2"'), "H.264 recording must pad odd source dimensions to even dimensions for yuv420p");
assert.doesNotMatch(recorder, /RECORDER CONSOLE|nf-rec-input|applyRecorderCommand|constructResolutionEnvelope/, "Gameplay-only recordings must not add the testing console or tuning overlays");
const consoleShowcase = await read("./record-console-showcase.mjs");
assert.match(consoleShowcase, /NF \/\/ RECORDER CONSOLE/);
for (const opcode of ["PACE", "GEN", "GATE", "HATCH", "RECHARGE", "COOLDOWN", "PERK", "WARD"]) {
  assert.ok(consoleShowcase.includes(opcode), "Console showcase must demonstrate " + opcode);
}
assert.match(consoleShowcase, /applyRecorderCommand/);
assert.match(consoleShowcase, /ffprobe/);
assert.match(consoleShowcase, /full decode|full decode:/i);
assert.match(consoleShowcase, /console-showcase\.mp4/);
assert.doesNotMatch(consoleShowcase, /rm\(webm,/, "Console showcase must not clean up an obsolete undefined WebM variable");
checks.push("separate console showcase covers all eight actor-local commands and validates playable audiovisual MP4");
assert.match(recorder, /waitForFunction\([\s\S]*MAX_RECORDING_MS[\s\S]*time_limit/, "Recorder must stop capture at its time limit without forcing a match result");
assert.ok(recorder.includes("canvas.captureStream(settings.fps)") && recorder.includes("audioStream.getAudioTracks()") && recorder.includes('audioState.contextState !== "running"') && recorder.includes("ffmpeg") && recorder.includes("ffprobe"), "Recorder must require active game audio, mux it with video, and validate the final MP4");
assert.ok(!recorder.includes("--mute-audio") && recorder.includes("videoBitsPerSecond: 950_000") && recorder.includes("crf: 29"), "Efficient mode must reduce capture bitrate and encoding cost without muting audio");
assert.ok(audio.includes("createMediaStreamDestination") && audio.includes("window.__NIGHTFALL_AUDIO_STREAM__") && audio.includes("__NIGHTFALL_AUDIO_RESUME__") && audio.includes("this.ctx.resume()"), "AudioEngine must expose and explicitly resume the synthesized mix for recording");
assert.doesNotMatch(gameApp, /RECORDER CONSOLE|nf-rec-input/, "Gameplay recorder must not inject its own overlay into the game UI");
assert.ok(gameApp.includes("recorderTesting: true") && !gameApp.includes("simulationSpeed: 3"), "CI must enable test-only actor controls without accelerating shared world time");
assert.match(game, /updateKillerAI\(this, this\.killer, aiDt \* this\.recorderScale\(this\.killer, "pace"\)\)/, "Recorder-controlled Killers must run the same shared Killer AI update as normal AI Killers");
assert.match(killerAI, /if \(!k \|\| \(k\.isPlayer && !game\.config\.simulationAI\)/, "Only recorder simulation mode may hand a player-slot Killer to the shared Killer AI");
assert.match(killerAI, /function moveToward[\s\S]{0,1200}setPath\(k, game\.map, tx, ty, opts\)[\s\S]{0,500}followPath\(k, speed, dt\)/, "Recorder Killer must inherit the normal A* path follower");
assert.doesNotMatch(recorder, /constructPaceEnvelope|PACE:/, "Gameplay-only recorder must not inject actor pace overrides; Killer AI timing remains native");
assert.ok(game.includes("applyRecorderCommand(packet)") && game.includes("isRecorderActor(entity)") && game.includes("recorderScale(entity, channel)"), "Game must enforce per-controlled-actor command ownership");
assert.ok(game.includes("this.isRecorderActor(sv) ? this.recorderScale(sv, \"generator\") : 1") && game.includes("this.recorderScale(s, \"gate\")") && game.includes("this.recorderScale(s, \"hatch\")"), "Generator, gate and hatch boosts must apply only to the controlled survivor contribution");
assert.doesNotMatch(game, /config\.simulationSpeed/, "Recorder controls must not speed up the shared match clock");
assert.ok(game.includes("isSurvivorInvincible(s)") && game.includes("!!this.cheats?.godMode || !!this.recorderInvincibilityActive"), "Recorder and god mode must share a central invincibility rule");
assert.ok(game.includes("s.statusEffects = {};") && game.includes("this.enforceRecorderInvincibility();"), "Final safety net must restore status and clear harmful effects");
assert.ok(game.includes("if (this.isSurvivorInvincible(s) && [\"downed\", \"carried\", \"hooked\", \"sacrificed\"].includes(s.status))"), "Invincibility must restore incapacitated states without skipping Survivor actions");
assert.ok(game.includes("if (this.isSurvivorInvincible(survivor)) continue;"), "Spore stream must skip invincible survivors");
assert.ok(game.includes("if (this.isSurvivorInvincible(s)) continue;") && game.includes("s.implantTimer = Math.max"), "Infection timer must skip invincible survivors");
assert.ok(game.includes("if (this.isSurvivorInvincible(s) || s.status === \"sacrificed\") return;"), "All sacrifice paths must respect invincibility");
assert.ok(game.includes("if (this.isSurvivorInvincible(s) || s.status !== \"hooked\") continue;"), "Hook timers must respect invincibility");
assert.ok(game.includes("if (s && !this.isSurvivorInvincible(s) && s.inLockerId === l.id"), "Locker grabs must respect invincibility");
assert.ok(game.includes("if (this.isSurvivorInvincible(s)) continue;") && game.includes("t.triggered = true;"), "Traps must respect invincibility");
assert.ok(interactions.includes("game.isSurvivorInvincible?.(s)"), "Shared attack, carry and hook interactions must respect invincibility");
assert.ok(game.includes("k.sporeWindup < 0.45") && game.includes("const regenRate = (k.sporeRecharging ? 100 / (ab.rechargeTime || 8) : 8) / (k.mods?.sporeRechargeMult || 1)"), "Infector must charge before infecting and passively regenerate unused tank charge");
assert.ok(game.includes("sporeWindup > 0 || this.sporeStream") && game.includes("? 0.82 : 1"), "Infector must move slower while charging or using Spore Stream");
assert.ok(render.includes('"CHARGING"') && render.includes('game.killer.action?.type === "close_hatch"') && render.includes('game.killer.action?.type === "kick_gen"') && render.includes('k.action?.type === "hook"'), "Charge-up, hatch, generator-kick and hook animations must be rendered");
assert.ok(interactions.includes("s.hookAnimationUntil = game.time + 0.85"), "Hook placement must trigger a Survivor animation");
checks.push("Missed Stalker dash recovery", "Infector charge-up and passive regeneration", "Infector channel slowdown", "hook/hatch/generator/dash animations");
checks.push("Last Resort", "three second-stage 2% self-unhook attempts", "shared player/AI movement", "Killer attack recovery slow", "50 percent post-hit Haste for 1.8 seconds", "timed side-validated status effects", "killer add-on modifier coverage");

const navigation = await readFile(new URL("../src/game/navigation.js", import.meta.url), "utf8");
assert.ok(navigation.includes("new PF.AStarFinder") && navigation.includes("dontCrossCorners:true"), "Pathfinding must use PathFinding.js A* without diagonal corner cutting");
assert.ok(navigation.includes("const offsets =") && navigation.includes("map.isSolidAt(center.x+ox,center.y+oy,opts)"), "Pathfinding must inflate obstacles by the moving character's full body clearance");
assert.ok(killerAI.slice(killerAI.indexOf("function moveToward"), killerAI.indexOf("function checkPalletBlock")).includes("A failed route is not permission"), "Killer AI must stop and replan when no valid route exists");
const survivorNavigator = ai.slice(ai.indexOf("function navigate"), ai.indexOf("function avoidTraps"));
assert.ok(!survivorNavigator.includes("fallback: steer directly") && !survivorNavigator.includes("const dx = tx - s.x") && survivorNavigator.includes("if (s.pathFailed)"), "Survivor AI must not substitute direct steering for a failed path and must not treat failure as arrival");
assert.ok(navigation.includes("pathStuck") && navigation.includes("watch.elapsed >= 0.65"), "Path followers must detect stalls and allow both AIs to replan");
assert.ok(navigation.includes("const walkabilityCache = new WeakMap()") && navigation.includes("byOptions.get(cacheKey)"), "A* walkability grids must be cached per map and collision state");
assert.match(ai, /canDropPalletForThreat[\s\S]{0,500}survivorSide !== 0 && killerSide !== 0 && survivorSide !== killerSide/, "Survivors should drop pallets from the far side or when the Killer is underneath");
assert.match(killerAI, /ai\.knownGeneratorIds = game\.generators\.map/, "Killer AI should know all generator locations at match start");
assert.match(ai, /ai\.knownGeneratorIds = game\.generators\.map/, "Survivor AI should know all generator locations at match start");
assert.match(game, /type: "gate_opening"/, "Gate opening should emit a medium-range sound event");
assert.match(audio, /gateOpeningAt\(x, y\)[\s\S]*?toneAt\(/, "Gate opening audio should be spatialized");
assert.match(await read("../src/game/config.js"), /gateOpenTime: 20/, "Exit gates should use the 20-second baseline");
checks.push("Known generator map intel", "local-only generator work intel", "side-aware pallet drops", "20-second exit gates", "spatial gate audio", "rebuilt authored map blockouts");
assert.match(perks, /for \(const \[id, reference\] of Object\.entries\(DBD_SURVIVOR_REFERENCE\)\)[\s\S]{0,400}perk\.implementationNote = reference\.implementationNote/ , "Survivor perk detail cards must show missing-system notes");
assert.match(perks, /for \(const \[id, reference\] of Object\.entries\(DBD_KILLER_REFERENCE\)\)[\s\S]{0,400}perk\.implementationNote = reference\.implementationNote/ , "Killer perk detail cards must show missing-system notes");
const parsePerkReferences = (name, endMarker) => {
  const start = perks.indexOf("const " + name + " = {");
  const end = perks.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, name + " reference block must exist");
  const refs = new Map();
  for (const line of perks.slice(start, end).split("\n")) {
    const match = line.match(/^\s*([a-z0-9_]+): \{.*?description: ("(?:\\\\.|[^"])*")/);
    if (match) refs.set(match[1], JSON.parse(match[2]));
  }
  return refs;
};
for (const [section, blockName, endMarker] of [
  ["PERKS", "DBD_SURVIVOR_REFERENCE", "for (const [id, reference]"],
  ["KILLER_PERKS", "DBD_KILLER_REFERENCE", "for (const [id, reference]"],
]) {
  const refs = parsePerkReferences(blockName, endMarker);
  const referenceStart = perks.indexOf("const " + blockName + " = {");
  const referenceEnd = perks.indexOf(endMarker, referenceStart);
  for (const line of perks.slice(referenceStart, referenceEnd).split("\n")) {
    if (line.includes("implemented: false")) assert.match(line, /implementationNote: "/, "Every unsupported DBD perk must explain which Nightfall system is missing");
    if (line.includes("implemented: true")) assert.match(line, /effects: \{/, "Every implemented DBD perk must declare gameplay modifiers");
  }
  for (const [id, description] of refs) {
    const entry = sourceCatalogue[section].find((perk) => perk.id === id);
    assert.ok(entry, "Source catalogue must contain DBD perk " + id);
    assert.equal(entry.desc, description, "Source catalogue description must match the DBD reference for " + id);
  }
}
assert.equal(sourceCatalogue.KILLER_PERKS.find((perk) => perk.id === "play_food")?.name, "Play With Your Food", "Play With Your Food must retain its correct DBD name");
assert.match(perks, /windows_opp: \{ description:[^\n]*implemented: true, effects: \{ showPalletAuras: true, showWindowAuras: true,[^\n]*windowVaultCooldown: 30 \} \}/, "Windows of Opportunity must reveal nearby pallets/windows, speed vaults and enforce cooldown");
assert.match(interactions, /const windowBonusReady = !isKiller && type === "window" && mods\.windowVaultCooldown > 0 && game\.time >= \(entity\.windowVaultReadyAt \|\| 0\)/, "Windows of Opportunity must cooldown only its speed bonus");
assert.match(interactions, /const vaultSpeed = \(mods\.vaultSpeed \|\| 1\) \/ \(mods\.windowVaultCooldown > 0 && !windowBonusReady \? 1\.1 : 1\)/);
assert.match(interactions, /if \(v\.windowBonusReady && mods\.windowVaultCooldown > 0\) entity\.windowVaultReadyAt/);
assert.match(interactions, /Math\.min\(3, SURVIVOR_BASE\.palletStun \+ \(mods\.palletStunBonus \|\| 0\)\)/);
assert.match(render, /mods\.windowAuraRange > 0 && ps && dist\(ps\.x, ps\.y, w\.x, w\.y\) > mods\.windowAuraRange/, "Windows of Opportunity auras must respect 24-metre range");
assert.match(perks, /empathy: \{ description:[^\n]*implemented: true, effects: \{ injuredSurvivorAuraRange: 128 \* 28 \} \}/, "Empathy must reveal injured and dying teammates within 128 metres");
assert.match(perks, /fixated: \{ description:[^\n]*implemented: true, effects: \{ walkSpeed: 1\.2 \}, implementationNote:/, "Fixated must grant 20% walking speed while clearly noting that personal Scratch Mark visibility is not modeled");
assert.match(perks, /botany_knowledge: \{ description:[^\n]*implemented: true, effects: \{ healSpeed: 1\.5 \}, implementationNote:/, "Botany Knowledge must grant 50% altruistic healing speed and disclose the missing Med-Kit penalty");
assert.match(game, /speed \*= mods\.walkSpeed \|\| 1/, "Fixated walking speed must affect actual survivor movement");
assert.match(game, /mods\.healSpeed/, "Botany Knowledge healing speed must feed the shared healing interaction");
assert.match(render, /mods\.injuredSurvivorAuraRange > 0[\s\S]{0,260}\["injured", "downed"\]/, "Empathy must render the correct teammate auras");
assert.match(perks, /kindred: \{ description:[^\n]*implemented: true, effects: \{ kindred: true \} \}/, "Kindred must be implemented");
assert.match(render, /if \(mods\.kindred\)[\s\S]{0,500}16 \* 28/, "Kindred must reveal teammates and the nearby Killer around a Hook");
assert.match(perks, /wake_up: \{ description:[^\n]*implemented: true, effects: \{ wakeUp: true, showGateAuras: true \} \}/, "Wake Up must reveal powered gates and scale gate speed");
assert.match(game, /const wakeUpSpeed = mods\.wakeUp \? 1\.1 \+ 0\.2 \* Math\.max\(0, livingSurvivors - 1\)/, "Wake Up must gain 10% plus 20% per other living Survivor");
assert.match(render, /mods\.showGateAuras && game\.powerOn/, "Wake Up must reveal gate switch auras after power-on");
assert.match(perks, /nurses_calling: \{ name: "A Nurse's Calling"[^\n]*implemented: true, effects: \{ healingAuraRange: 32 \* 28 \} \}/, "A Nurse's Calling must reveal healing Survivors within 32 metres");
assert.match(render, /mods\.healingAuraRange \|\| 0\) > d && \(s\.selfHealing \|\| s\.healingTargetId \|\| s\.healProgress > 0\)/, "A Nurse's Calling must only reveal Survivors currently healing or being healed");
assert.match(render, /mods\.healingAuraRange > 0 && dist\(killer\.x, killer\.y, s\.x, s\.y\) < mods\.healingAuraRange/, "Nurse's Calling must reveal healing auras on-screen as well as off-screen");
assert.match(render, /if \(empathyAura \|\| kindredAura\)[\s\S]{0,500}ctx\.arc\(x, y/, "Empathy and Kindred must visibly highlight teammates in-world");
assert.match(render, /game\.powerOn && game\.playerMods\?\.showGateAuras[\s\S]{0,500}strokeRect\(px - 7/, "Wake Up must visibly highlight powered Exit Gates in-world");
assert.match(render, /const gearheadMarked =[\s\S]{0,1200}GEARHEAD/, "Gearhead must visibly highlight revealed Generators in-world");
assert.match(perks, /borrowed_time: \{ description:[^\n]*implemented: true, effects: \{ unhookEnduranceTime: 10, unhookHaste: 1\.1, unhookHasteTime: 10 \} \}/, "Borrowed Time must be enabled in the final DBD reference table");
assert.match(perks, /merciless_storm: \{ description:[^\n]*implemented: true, effects: \{ mercilessStorm: true \} \}/, "Merciless Storm must be marked implemented");
assert.match(game, /gen\.progress >= 90 && !gen\.mercilessStormTriggered[\s\S]{0,220}gen\.mercilessStormActive = true/, "Merciless Storm must begin continuous checks at 90 percent");
assert.match(interactions, /mercilessStormFail \? 20 : SURVIVOR_BASE\.skillFailStun/, "Missing a Merciless Storm check must block the Generator for 20 seconds");
assert.match(perks, /gearhead: \{ description:[^\n]*implemented: true, effects: \{ gearhead: true \} \}/, "Gearhead must be marked implemented");
assert.match(interactions, /game\.killer\?\.mods\?\.gearhead\) game\.killer\.gearheadActiveUntil = game\.time \+ 30/, "Gearhead must activate for 30 seconds after a health-state loss");
assert.match(interactions, /bonus && game\.killer\?\.mods\?\.gearhead[\s\S]{0,150}gearheadRevealedUntil = game\.time \+ 10/, "Gearhead must reveal a Generator after a Great Skill Check");
assert.match(render, /mods\.gearhead && game\.time < \(killer\.gearheadActiveUntil \|\| 0\)[\s\S]{0,200}GEARHEAD GEN/, "Gearhead Generator Auras must be visible to the Killer");


console.log("PASS: " + checks.length + " perk/gameplay regression checks");
for (const check of checks) console.log("  ✓ " + check);

assert.match(await read("../src/game/navigation.js"), /new PF\.AStarFinder/, "Navigation must use PathFinding.js A*");
assert.match(await read("../src/game/ai/yukaTactics.js"), /new MemorySystem/, "AI memory must use Yuka perception memory");
assert.match(await read("../src/game/ai/yukaTactics.js"), /new FuzzyModule/, "AI decisions must use Yuka fuzzy inference");


assert.match(perks, /sprint_burst: \{[\s\S]*?implemented: true, effects: \{ chaseHaste: 1\.5, chaseHasteTime: 2, chaseCooldown: 40 \} \}/, "Sprint Burst must use its 50% two-second Haste and 40-second Exhausted cooldown");
assert.match(perks, /lithe: \{[\s\S]*?implemented: true, effects: \{ postVaultHaste: 1\.5, postVaultHasteTime: 3, postVaultCooldown: 40, exhaustOnVault: true \} \}/, "Lithe must use its 50% three-second post-vault Haste and Exhausted cooldown");
assert.match(game, /running && moving && !s\.wasRunning/, "Sprint Burst must trigger when running begins");
assert.match(perks, /technician: \{ description:[^\n]*implemented: true, effects: \{ silentSkillFail: true, skillFailPenaltyMult: 1\.5 \} \}/, "Technician must suppress failed-check notifications and increase regression penalty");
assert.match(perks, /hyperfocus: \{ description:[^\n]*implemented: true, effects: \{ hyperfocus: true \} \}/, "Hyperfocus must be wired to its token system");
assert.match(interactions, /export function startHealingSkillCheck[\s\S]{0,1200}targetType: "heal"/, "Hyperfocus must generate skill checks while healing another Survivor or self-healing");
assert.match(game, /mods\.hyperfocus && healingTarget[\s\S]{0,600}I\.startHealingSkillCheck\(this, s, healingTarget\)/, "Healing skill checks must be scheduled during supported healing actions");
assert.match(interactions, /healTarget\.healProgress = Math\.min\(1,[\s\S]{0,180}0\.003 \* s\.hyperfocusStacks/, "Hyperfocus tokens must increase Great Skill Check healing progress");

assert.match(interactions, /s\.hyperfocusStacks = Math\.min\(6,[\s\S]{0,350}hyperfocusBonus[\s\S]{0,200}fastTrackBonus/, "Hyperfocus and Fast Track must grant their Great Skill Check progress bonuses");
assert.match(interactions, /survivor\.fastTrackTokens = Math\.min\(7/, "Fast Track must gain up to seven tokens when another Survivor is hooked");
assert.match(interactions, /mods\.hyperfocus \|\| mods\.fastTrack/, "Fast Track must create a Great Skill Check zone even without another bonus-zone perk");
assert.match(perks, /second_wind: \{ description:[^\n]*implemented: true, effects: \{ secondWind: true \} \}/, "Second Wind must be marked implemented");
assert.match(interactions, /target\.secondWindReadyAt = game\.time \+ 20[\s\S]{0,100}applyStatusEffect\?\.\(target, "broken", 20\)/, "Second Wind must apply Broken and start its twenty-second timer on unhook");
assert.match(game, /if \(mods\.secondWind\) s\.secondWindArmed = true/, "Second Wind must arm after completing an altruistic heal");
assert.match(perks, /deliverance: \{ description:[^\n]*implemented: true, effects: \{ deliverance: true \} \}/, "Deliverance must be marked implemented");
assert.match(interactions, /s\.deliverancePendingUntil = game\.time \+ 10[\s\S]{0,100}target\.deliveranceRescuerId = s\.id/, "Deliverance must require the rescued Survivor to remain safe for ten seconds");
assert.match(game, /entity\.deliverancePendingUntil > 0[\s\S]{0,160}entity\.deliveranceReady = true/, "Deliverance must become available after a safe unhook");
assert.match(perks, /made_for_this: \{ description:[^\n]*implemented: true, effects: \{ injuredHaste: 1\.03, enduranceOnAltruisticHeal: true \} \}/, "Made for This must grant injured Haste and post-heal Endurance");
assert.match(game, /mods\.enduranceOnAltruisticHeal[\s\S]{0,300}enduranceAvailable = true/, "Made for This Endurance must activate after an altruistic heal");
assert.match(perks, /overcome: \{ description:[^\n]*implemented: true, effects: \{ overcome: true \} \}/, "Overcome must be marked implemented");
assert.match(interactions, /const overcomeReady = mods\.overcome[\s\S]{0,500}applyStatusEffect\?\.\(s, "exhausted", 40\)/, "Overcome must extend the injury sprint and apply Exhausted");
assert.match(perks, /resilience: \{ description:[^\n]*implemented: true, effects: \{ resilience: true \} \}/, "Resilience must use the existing injured-action speed multiplier");
assert.match(perks, /deadlock: \{ description:[^\n]*implemented: true, effects: \{ deadlockDuration: 25 \} \}/, "Deadlock must block a Generator for 25 seconds");
assert.match(perks, /brutal_strength: \{ description:[^\n]*implemented: true, effects: \{ palletBreakSpeed: 1\.2 \} \}/, "Brutal Strength must be implemented");
assert.match(game, /type === "kick_gen"\) duration = 1\.1 \/ \(\(mods\.palletBreakSpeed \|\| 1\) \* fireUpMultiplier\)/, "Brutal Strength must accelerate Generator damage as well as pallet breaking");
assert.match(perks, /whispers: \{ description:[^\n]*implemented: true, effects: \{ whispers: true \} \}/, "Whispers must be implemented as proximity notification without aura reveal");
assert.match(game, /Whispers: a Survivor is nearby[\s\S]{0,150}whispersActive = nearby/, "Whispers must notify only when a Survivor enters its radius");
assert.match(perks, /relentless: \{ description:[^\n]*implemented: true, effects: \{ attackRecoveryHit: 0\.9, attackRecoveryMiss: 0\.6 \} \}/, "Relentless must apply separate successful and missed Basic Attack recovery bonuses");
assert.match(perks, /unnerving: \{ (?:name: "[^"]+", )?description:[^\n]*implemented: true, effects: \{ unnervingPresence: true \} \}/, "Unnerving Presence must be implemented");
assert.match(interactions, /unnervingActive[\s\S]{0,250}0\.4[\s\S]{0,300}1\.1/, "Unnerving Presence must reduce Skill Check zones by 60% and increase frequency by 10% within range");
assert.match(perks, /thanatophobia: \{ description:[^\n]*implemented: true, effects: \{ thanatophobia: true \} \}/, "Thanatophobia must be implemented");
assert.match(game, /thanatophobiaRepairFactor/, "Thanatophobia must slow Generator repair");
assert.match(game, /resilienceMultiplier \* thanatophobiaFactor/, "Thanatophobia must slow healing based on injured, downed and hooked Survivors");
assert.match(perks, /fire_up: \{ description:[^\n]*implemented: true, effects: \{ fireUp: true \} \}/, "Fire Up must be implemented");
assert.match(game, /fireUpStacks = Math\.min\(5/, "Fire Up must gain up to five tokens");
assert.match(game, /const fireUpMultiplier = mods\.fireUp[\s\S]{0,1000}duration = 1\.1 \/ \(\(mods\.palletBreakSpeed \|\| 1\) \* fireUpMultiplier\)/, "Fire Up and Brutal Strength must accelerate Generator damage");
assert.match(perks, /corrupt: \{ description:[^\n]*implemented: true, effects: \{ corruptBlock: true \} \}/, "Corrupt Intervention must be implemented");
assert.match(game, /slice\(0, 3\)[\s\S]{0,120}blockedUntil = 120/, "Corrupt Intervention must block the three farthest Generators for 120 seconds");
assert.match(interactions, /game\.killer\.corruptEnded = true[\s\S]{0,180}gen\.blockedUntil = game\.time/, "Corrupt Intervention must end when the first Survivor is downed");
assert.match(perks, /iron_grip: \{ description:[^\n]*implemented: true, effects: \{ wiggleStrengthMult: 0\.25, carryEscapeTimeMult: 1\.12 \} \}/, "Iron Grasp must reduce wiggle strength and extend escape threshold");
assert.match(game, /wiggleThreshold[\s\S]{0,200}wiggleStrengthMult/, "Iron Grasp must change the actual carry escape interaction");
assert.match(perks, /no_way_out: \{ description:[^\n]*implemented: true, effects: \{ noWayOut: true \} \}/, "No Way Out must be implemented");
assert.match(interactions, /k\.noWayOutTokens = Math\.min\(4/, "No Way Out must gain one token per first hook of each Survivor");
assert.match(game, /const blockDuration = Math\.min\(60, 12 \+ 12 \* \(this\.killer\.noWayOutTokens \|\| 0\)\)/, "No Way Out must calculate the 12-to-60-second block from hook tokens");
assert.match(game, /for \(const gate of this\.gates\) gate\.blockedUntil = this\.time \+ blockDuration/, "No Way Out must block both gates on the first gate interaction");
assert.match(game, /applyStatusEffect\(s, "exhausted", 40\)/, "Sprint Burst must apply Exhausted after activation");
assert.match(interactions, /!game\.hasStatusEffect\?\.\(entity, "exhausted"\)[\s\S]{0,350}if \(mods\.exhaustOnVault\) game\.applyStatusEffect\?\.\(entity, "exhausted", 40\)/, "Lithe must respect and apply Exhausted after a successful vault");
assert.match(interactions, /!mods\.exhaustOnVault \|\| v\.type === "window"/, "Lithe must only trigger after a Window vault");


assert.match(perks, /adrenaline_rush: \{ name: "Adrenaline"[\s\S]*?implemented: true, effects: \{ endgameHaste: 1\.5, endgameHasteTime: 4 \} \}/, "Adrenaline must map its 50% four-second Haste");
assert.match(game, /activateAdrenaline\(s\)[\s\S]{0,1100}applyStatusEffect\(s, "exhausted", 40\)/, "Adrenaline must heal one health state, apply Haste and Exhausted, and work while Exhausted");
assert.match(game, /for \(const survivor of this\.survivors\) this\.activateAdrenaline\(survivor\)/, "Adrenaline must activate for every eligible Survivor when gates are powered");
assert.match(interactions, /target\.adrenalinePending\) game\.activateAdrenaline\?\.\(target\)/, "Pending Adrenaline must activate after unhooking");
assert.match(interactions, /s\.adrenalinePending\) game\.activateAdrenaline\?\.\(s\)/, "Pending Adrenaline must activate after the Killer drops a carried Survivor");

assert.match(perks, /buckle_up: \{[^\n]*implemented: true, effects: \{ buckleUp: true \}/, "Buckle Up must be implemented");
assert.match(perks, /no_mither: \{[^\n]*implemented: true, effects: \{ noMither: true \}/, "No Mither must be implemented");
assert.match(game, /if \(s\.mods\.noMither\) s\.status = "injured"/, "No Mither must start AI Survivors injured");
assert.match(interactions, /!getMods\(game, target\)\.noMither/, "No Mither must prevent altruistic healing");
assert.match(game, /canSelfHeal\(s\) \{[\s\S]{0,650}return !mods\.noMither &&/, "No Mither must prevent self-healing");
assert.match(game, /canSelfHeal\(s\) \{[\s\S]{0,180}this\.hasStatusEffect\(s, "broken"\)/, "Broken must prevent self-healing");
assert.match(game, /return !mods\.noMither && \(\(s\.itemId === "medkit" && \(s\.itemCharges \|\| 0\) > 0\) \|\| originalFlag\(this,s,"selfHeal"\)\)/, "Self-healing requires a charged Med-Kit or Self Medicate");
assert.match(game, /const canNoMither = !!mods\.noMither[\s\S]{0,450}if \(canSelfRecover && s\.recoverProgress >= 1\)/, "No Mither must allow full self-recovery");
assert.match(game, /if \(mods\.buckleUp\)[\s\S]{0,180}t\.hasteMult = 1\.5/, "Buckle Up must grant 50% Haste after a revive");
assert.match(render, /const buckleUpReveal = [\s\S]{0,600}buckleUp/, "Buckle Up must reveal the Killer Aura during a revive");
checks.push("No Mither self-recovery and anti-healing", "Buckle Up revive aura and Haste");

assert.match(perks, /buckle_up: \{[^\n]*implemented: true, effects: \{ buckleUp: true \}/, "Buckle Up must be implemented");
assert.match(perks, /no_mither: \{[^\n]*implemented: true, effects: \{ noMither: true \}/, "No Mither must be implemented");
assert.match(game, /if \(s\.mods\.noMither\) s\.status = "injured"/, "No Mither must start AI Survivors injured");
assert.match(interactions, /!getMods\(game, target\)\.noMither/, "No Mither must prevent altruistic healing");
assert.match(game, /canSelfHeal\(s\) \{[\s\S]{0,650}return !mods\.noMither &&/, "No Mither must prevent self-healing");
assert.match(game, /canSelfHeal\(s\) \{[\s\S]{0,180}this\.hasStatusEffect\(s, "broken"\)/, "Broken must prevent self-healing");
assert.match(game, /return !mods\.noMither && \(\(s\.itemId === "medkit" && \(s\.itemCharges \|\| 0\) > 0\) \|\| originalFlag\(this,s,"selfHeal"\)\)/, "Self-healing requires a charged Med-Kit or Self Medicate");
assert.match(game, /const canNoMither = !!mods\.noMither[\s\S]{0,450}if \(canSelfRecover && s\.recoverProgress >= 1\)/, "No Mither must allow full self-recovery");
assert.match(game, /if \(mods\.buckleUp\)[\s\S]{0,180}t\.hasteMult = 1\.5/, "Buckle Up must grant 50% Haste after a revive");
assert.match(render, /const buckleUpReveal = [\s\S]{0,600}buckleUp/, "Buckle Up must reveal the Killer Aura during a revive");
assert.match(game, /Hold to recover yourself/, "No Mither and Unbreakable must expose a clear self-recovery prompt");

assert.match(perks, /ruin: \{[^\n]*implemented: true, effects: \{ hexRuin: true \}/, "Hex: Ruin must be linked to its Hex Totem");
assert.match(perks, /hex_ruin: \{[^\n]*implemented: true, effects: \{ hexRuin: true \}/, "Hex: Ruin alias must use the same totem effect");
assert.match(perks, /hex_noed: \{[^\n]*implemented: true, effects: \{ noed: true \}/, "No One Escapes Death must require an active Hex Totem");
assert.match(game, /if \(this\.killer\.mods\?\.noed\)[\s\S]{0,500}dullTotem\.hexType = "noed"/, "No One Escapes Death must expose Survivors only if a Dull Totem remains");

assert.match(perks, /spine_chill: \{[^\n]*implemented: true, effects: \{ spineChill: true \}/, "Spine Chill must be implemented");
assert.match(game, /gazeDistance <= 40 \* 28[\s\S]{0,500}spineChillUntil = this\.time \+ 12/, "Spine Chill must detect the Killer facing the Survivor and activate for 12 seconds");
assert.match(interactions, /const spineChillMultiplier = [^\n]*;[\s\S]{0,250}const duration = [^\n]*spineChillMultiplier/, "Spine Chill must increase vault speed during its active window");
assert.match(perks, /shadowborn: \{[^\n]*implemented: true, effects: \{ visionRangeMult: 1\.15 \}/, "Shadowborn must widen the camera view");
assert.match(render, /const scale = Math\.max\(0\.8, Math\.min\(1\.55, h \/ viewHeight\)\) \/ \(game\.mode === "survivor" \? \(game\.playerMods\?\.visionRangeMult \|\| 1\) : 1\)/, "Shadowborn must change the actual camera framing");

assert.match(perks, /blood_pact: \{[^\n]*implemented: true, effects: \{ bloodPact: true \}/, "Blood Pact must be implemented");
assert.match(game, /this\.obsessionId = this\.survivors\[Math\.floor\(Math\.random\(\) \* this\.survivors\.length\)\]/, "Each match must assign one Obsession");
assert.match(game, /s\.bloodPactHasteActive = true[\s\S]{0,100}t\.bloodPactHasteActive = true/, "Blood Pact must activate proximity Haste for both healers");
assert.match(interactions, /function recordSaveBestToken[\s\S]{0,350}Math\.min\(8, stacks \+ 1\)/, "Save the Best for Last must award up to eight tokens for non-Obsession Basic Attack hits");
assert.match(game, /saveBestRecovery = Math\.max\(0\.6, 1 - 0\.05 \* Math\.min\(8/, "Save the Best for Last must reduce successful Basic Attack recovery");
assert.match(perks, /save_best: \{ name: "Save the Best for Last"[\s\S]{0,300}implemented: true, effects: \{ saveBest: true \}/, "Save the Best for Last must be implemented");
assert.match(game, /this\.killer\.mods\?\.rancor[\s\S]{0,260}rancorAuraUntil = this\.time \+ 3/, "Rancor must reveal Survivor Auras when a Generator completes");
assert.match(game, /if \(this\.killer\.mods\?\.rancor\)[\s\S]{0,250}statusEffects\.exposed = Infinity/, "Rancor must expose the Obsession in the Endgame");

assert.match(perks, /play_food: \{ name: "Play With Your Food"[\s\S]{0,320}implemented: true, effects: \{ playWithFood: true \}/, "Play With Your Food must be implemented");
assert.match(killerAI, /target\.id === game\.obsessionId && k\.mods\?\.playWithFood[\s\S]{0,120}playWithFoodTokens = Math\.min\(3/, "Play With Your Food must gain tokens when the Obsession escapes a chase");
assert.match(game, /playWithFoodSpeed = killerMods\.playWithFood \? 1 \+ 0\.05 \* Math\.min\(3/, "Play With Your Food must grant 5% Haste per token");
assert.match(game, /if \(k\.mods\?\.playWithFood && \(k\.playWithFoodTokens \|\| 0\) > 0\) k\.playWithFoodTokens--/, "Play With Your Food must consume tokens on Basic and Lunge attacks");

assert.match(perks, /saboteur: \{ description:[^\n]*implemented: true, effects: \{ saboteur: true \}/, "Saboteur must be implemented");
assert.match(game, /hook\.sabotagedUntil = this\.time \+ 30[\s\S]{0,100}s\.saboteurReadyAt = this\.time \+ 90/, "Saboteur must disable a Hook for 30 seconds and apply a 90-second cooldown");
assert.match(game, /this\.time < \(hook\.sabotagedUntil \|\| 0\)\) return/, "Killer must not hook a Survivor on a sabotaged Hook");
assert.match(render, /mods\.saboteur && game\.killer\?\.carryingId/, "Saboteur must reveal nearby Hook Auras while the Killer carries a Survivor");
assert.match(perks, /wiretap: \{ description:[^\n]*implemented: true, effects: \{ wiretap: true \}/, "Wiretap must be implemented");
assert.match(game, /wiretapRepairCharge = Math\.min\(50[\s\S]{0,150}contribution \* dt/, "Wiretap must charge from actual Generator repair work");
assert.match(game, /target\.wiretapUntil = this\.time \+ 120/, "Wiretap must remain active for 120 seconds");
assert.match(render, /wiretapReveal = game\.mode === "survivor"[\s\S]{0,220}14 \* 28/, "Wiretap must reveal the Killer Aura within 14 metres");
assert.match(game, /g\.wiretapUntil = 0;[\s\S]{0,100}g\.wiretapOwnerId = null/, "Kicking a Generator must disable its Wiretap");

assert.match(perks, /clairvoyance: \{ description:[^\n]*implemented: true, effects: \{ clairvoyance: true \}/, "Clairvoyance must be implemented");
assert.match(game, /this\.totems = this\.hooks\.slice\(0, 5\)/, "Five Totems must spawn in each Trial");
assert.match(game, /cleanseProgress = \(totem\.cleanseProgress \|\| 0\) \+ actionDt \/ 8\.5/, "Survivors must be able to cleanse Totems");
assert.match(game, /if \(km\.hexRuin && this\.isHexActive\("ruin"\)\) reg \+= 0\.275/, "Hex: Ruin must stop regressing Generators after its Totem is cleansed");
assert.match(game, /if \(this\.killer\.mods\?\.noed\)[\s\S]{0,500}dullTotem\.hexType = "noed"/, "No One Escapes Death must activate only while a Dull Totem remains");
assert.match(interactions, /game\.killer\.devourTokens = Math\.min\(5[\s\S]{0,300}game\.killer\.devourTokens >= 3/, "Devour Hope must gain distance-based tokens and expose Survivors at three");
assert.match(interactions, /devourHasteUntil = game\.time \+ 10/, "Devour Hope must grant its 10-second post-hook Haste");
assert.match(render, /_drawTotems\(ctx, game, inView\)/, "Totems must be visible in the game world");
assert.match(render, /mods\.clairvoyance && game\.time < \(ps\.clairvoyanceUntil \|\| 0\)/, "Clairvoyance must reveal nearby Generator, Exit Gate, and Hatch Auras");

assert.match(perks, /low_profile: \{ description:[^\n]*implemented: true, effects: \{ lowProfile: true \}/, "Low Profile must be implemented");
assert.match(game, /remainingSurvivors\.length === 1 && !s\.lowProfileTriggered[\s\S]{0,120}s\.lowProfileUntil = this\.time \+ 90/, "Low Profile must activate for 90 seconds when the Survivor is last alive");
assert.match(game, /if \(!lowProfileActive && !originalFlag\(this,s,"scratchHidden"\)\)[\s\S]{0,180}type: "scratch"/, "Low Profile must suppress Scratch Mark trails");
assert.match(game, /if \(!lowProfileActive && !mods\.noMither\)[\s\S]{0,180}type: "blood"/, "Low Profile and No Mither must suppress Blood Pool trails");
assert.match(render, /_drawTrails\(ctx, game, inView\)[\s\S]{0,120}game\.mode !== "killer"/, "Only the Killer must see survivor tracking trails");

assert.match(game, /type: "scratch"[\s\S]{0,120}expiresAt: this\.time \+ 5/, "Running Survivors must leave temporary Scratch Mark trails");
assert.match(game, /type: "blood"[\s\S]{0,120}expiresAt: this\.time \+ 8/, "Injured Survivors must leave temporary Blood Pool trails");
assert.match(game, /nextGruntAt = this\.time \+ 4\.5[\s\S]{0,180}type: "grunt"/, "Injured Survivors must create periodic tracking-noise clues");
assert.match(killerAI, /const newestTrail = \[\.\.\.\(game\.trails \|\| \[\]\)\][\s\S]{0,450}ai\.state = "investigate"/, "Killer AI must be able to investigate visible Survivor trails");

assert.match(game, /!lowProfileActive && !mods\.noMither[\s\S]{0,120}type: "blood"/, "No Mither must suppress Blood Pool trails");
assert.match(game, /strength: mods\.noMither \? 0\.25 : 1/, "No Mither must reduce tracking-noise range by 75 percent");
assert.match(killerAI, /hearRange \* \(n\.strength \|\| 1\)/, "Killer hearing must respect reduced Grunt noise range");
assert.match(game, /if \(this\.hatch\?\.open\)[\s\S]{0,200}this\.powerExitGates\(\)/, "Hatch closure must use shared endgame activation");
assert.match(game, /powerExitGates\(\) \{[\s\S]{0,500}dullTotem\.hexType = "noed"/, "Shared endgame activation must activate the hex perk");

assert.match(game, /if \(k\.mods\?\.playWithFood && !this\.config\.simulationAI\)[\s\S]{0,700}playWithFoodTokens = Math\.min\(3/, "Player-controlled Killers must gain Play With Your Food tokens after losing the Obsession");

assert.ok(!perks.includes("balanced_landing"), "Balanced Landing must be removed from the 2D perk catalogue");
assert.ok(!perks.includes("balanced_landing: { vaultSpeed"), "Balanced Landing must not leave behind a fake vault-speed effect");
assert.match(perks, /streetwise: \{ description:[^\n]*Reduce Item consumption by 25%/, "Streetwise must remain in the perk catalogue");
assert.match(perks, /overwhelming: \{ name: "Overwhelming Presence", description:[^\n]*consume Item charges 100% faster/, "Overwhelming Presence must remain in the perk catalogue");

assert.match(perks, /export const SURVIVOR_ITEMS = \[[\s\S]*id: "medkit"[\s\S]*id: "toolbox"/, "Survivor Med-Kit and Toolbox items must exist");
assert.match(perks, /streetwise: \{ description:[^\n]*implemented: true, effects: \{ streetwise: true \}/, "Streetwise must be implemented");
assert.match(perks, /overwhelming: \{ name: "Overwhelming Presence", description:[^\n]*implemented: true, effects: \{ overwhelming: true \}/, "Overwhelming Presence must be implemented");
assert.match(game, /itemSpeed = 1 \+ 0\.30 \* Math\.min\(1, sv\.itemCharges \/ Math\.max\(chargeCost, Number\.EPSILON\)\)/, "Toolboxes must increase Generator repair speed while consuming charges");
assert.match(game, /medkitActive \? 1\.5 : 1/, "Med-Kits must increase healing speed while consuming charges");
assert.match(game, /streetwiseFactor = ownStreetwise \|\| nearbyStreetwise \? 0\.75 : 1/, "Streetwise must reduce item consumption for nearby Survivors");
assert.match(game, /overwhelmingFactor = this\.killer\.mods\?\.overwhelming && I\.dist\(this\.killer\.x, this\.killer\.y, sv\.x, sv\.y\) <= 32 \* 28 \? 2 : 1/, "Overwhelming Presence must double item consumption in Terror Radius");
assert.match(menu, /id="survivor-item"[\s\S]{0,400}SURVIVOR_ITEMS\.map/, "Survivor item selection must be available in the loadout");

assert.match(perks, /mods\.streetwise = mods\.streetwise \|\| !!e\.streetwise/, "Streetwise must be included in modifier aggregation");
assert.match(perks, /mods\.overwhelming = mods\.overwhelming \|\| !!e\.overwhelming/, "Overwhelming Presence must be included in modifier aggregation");
assert.match(perks, /streetwise: false,[\s\S]{0,50}overwhelming: false/, "Item perk modifier flags must have defaults");

// Load the actual catalogue with its JSON dependency inlined for Node 20/24.
const { PERK_ART, getPerkArt } = await import("../src/game/perkArt.js");
const catalogueModule = perks.replace('import sourceCatalogue from "./sourceCatalogue.json";', 'const sourceCatalogue = ' + JSON.stringify(sourceCatalogue) + ';').replace('"./originalPerks.js"', JSON.stringify(new URL("../src/game/originalPerks.js", import.meta.url).href));
const { ALL_PERKS: actualPerks } = await import("data:text/javascript," + encodeURIComponent(catalogueModule));
assert.equal(Object.keys(PERK_ART).length, actualPerks.length, "Every perk must have its own illustration");
assert.equal(new Set(Object.values(PERK_ART)).size, actualPerks.length, "Perk illustrations must not be duplicates");
for (const perk of actualPerks) {
  assert.ok(getPerkArt(perk.id)?.startsWith("data:image/svg+xml,"), "Missing artwork for " + perk.id);
  assert.match(PERK_ART[perk.id], /^<svg[^>]+>[\s\S]+<\/svg>$/, "Invalid artwork for " + perk.id);
}
for (const file of ["MenuScreen", "Hud", "EndScreen", "GameApp", "TouchControls"]) {
  const component = await read("../src/components/game/" + file + ".jsx");
  assert.match(component, /<PerkIcon\s+id=/, file + " must use the shared perk artwork");
}
console.log("Verified " + actualPerks.length + " unique perk illustrations across all five game screens.");
