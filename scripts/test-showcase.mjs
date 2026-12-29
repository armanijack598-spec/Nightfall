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
  const { Input } = await vite.ssrLoadModule("/src/game/input.js");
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
    config: { mode: "survivor", killerType: "stalker", perks: ["dead_hard", "last_resort", "clairvoyance", "wiretap"], addons: [], killerAddons: [] },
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
    // Last Resort now buys time, not a guaranteed escape. Exercise both the
    // actual timer extension and the ordinary seeded 2% success path.
    survivor.hookTimer = 7;
    game.updateHooks(0);
    assert.equal(survivor.hookTimer, 19, "Last Resort extends the second stage once");
    survivor.hookTimer = 7;
    game.updateHooks(0);
    assert.equal(survivor.hookTimer, 7, "Last Resort cannot extend the timer twice");
    const roll = Math.random;
    try {
      Math.random = () => 0.01;
      assert.equal(game.attemptSelfUnhook(survivor), true);
    } finally { Math.random = roll; }
    assert.equal(survivor.status, "injured");
    assert.equal(survivor.unhookedAt, game.time);
    assert.equal(hook.survivorId, null);
    assert.equal(survivor.stats.rescued, rescues, "Self-unhook must not count as a teammate rescue");
    assert.equal(game.canDeadHard(survivor, false), false);
    assert.equal(game.activateDeadHard(survivor, true), true);
    assert.equal(survivor.enduranceAvailable, true);
    assert.equal(game.canDeadHard(survivor, true), false, "Dead Hard must respect exhaustion and cooldown");
    survivor.clairvoyanceReady = true;
    assert.equal(game.activatePlayerPerk(survivor, "clairvoyance"), true);
    assert.equal(survivor.clairvoyanceReady, false);
    assert.equal(survivor.clairvoyanceUntil, game.time + 8);
    const generator=game.generators[0];
    Object.assign(survivor,{x:generator.x,y:generator.y,wiretapRepairCharge:50});
    assert.equal(game.activatePlayerPerk(survivor, "wiretap"), true);
    assert.equal(generator.wiretapUntil,game.time+120);
    assert.equal(survivor.wiretapRepairCharge,0);
    assert.equal(game.activatePlayerPerk(survivor, "wiretap"), false);

    Object.assign(survivor, { status: "hooked", hookStage: 2, hookTimer: 0.5, hookId: hook.id, selfUnhookAttempts: 0, nextSelfUnhookAt: 0 });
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
  // Exercise the actual interaction and world-update entry points for the new
  // rules, not just their pure rule handlers.
  const I = await vite.ssrLoadModule("/src/game/interactions.js");
  const { computeModifiers } = await vite.ssrLoadModule("/src/game/perks.js");
  const { originalRegression, originalKillerAura, originalFactor } = await vite.ssrLoadModule("/src/game/originalPerks.js");
  const audio = new Proxy({}, { get: () => () => {} });
  const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, `expected ${b}, got ${a}`);
  const originalGame = new Game({
    canvas:null,config:{mode:"killer",killerType:"stalker",perks:["hex_overgrowth","blackout_clause","hard_reset","scorched_circuit"],addons:[],killerAddons:[]},
    input:{autoHit:false},audio,settings:{sound:false,debug:false},onSnapshot:()=>{},onEnd:()=>{},
  });
  try {
    originalGame.time=50;
    const [gen,other]=originalGame.generators;
    Object.assign(gen,{progress:75,regressionEvents:0,kickLocked:false,repairingIds:[],blockedUntil:0});
    Object.assign(other,{x:gen.x+70,y:gen.y,progress:60,repairingIds:[]});
    for(const remaining of originalGame.generators.slice(2))remaining.progress=0;
    const k=originalGame.killer;
    Object.assign(k,{x:gen.x,y:gen.y});
    assert.equal(originalGame.startKillerAction(k,"kick_gen",{genId:gen.id}),true);
    k.action.duration=1;
    originalGame.updateKiller(1);
    near(gen.progress,70);
    near(originalRegression(originalGame,gen),.30);
    near(originalRegression(originalGame,other),.25);
    const hex=originalGame.totems.find(t=>t.hexType==="hex_overgrowth");
    assert.ok(hex,"Original Hex must use a real Totem");
    originalGame.cleanseTotem(hex,null);
    near(originalRegression(originalGame,other),0);
    const [bot,...rest]=originalGame.survivors;
    for(const sv of rest){sv.repairTargetId=null;sv.healingTargetId=null;sv.selfHealing=false;}
    bot.mods=computeModifiers(["all_or_nothing","quick_repair","glass_cannon"]);
    Object.assign(bot,{status:"healthy",x:gen.x,y:gen.y,repairTargetId:gen.id,skillTimer:20});
    originalGame.updateSurvivorActions(0);
    assert.ok(originalKillerAura(originalGame,k,bot),"Repairing the monitored Generator reveals the actual AI actor");
    near(originalFactor(originalGame,bot,"repair",{gen}),1.35); // capped Quick Repair + Glass Cannon
    const before=gen.progress;
    bot.ai.pendingSkill={genId:gen.id,at:originalGame.time,willSucceed:true,willBonus:true};
    originalGame.updateSkillChecks(0);
    near(gen.progress,before+8); // base skill progress + original Great bonus
    bot.ai.pendingSkill={genId:gen.id,at:originalGame.time,willSucceed:false,willBonus:false};
    originalGame.updateSkillChecks(0);
    near(gen.progress,before-3);
    near(gen.blockedUntil,originalGame.time+3.2);
    bot.hitProtectionUntil=0;
    assert.ok(I.applyHit(originalGame,k,bot,true));
    assert.equal(bot.status,"downed","Glass Cannon must change real hit resolution");
  } finally { originalGame.destroy(); }

  const survivorGame = new Game({
    canvas:null,config:{mode:"survivor",killerType:"stalker",perks:["all_or_nothing","quick_thinker","safe_hands","safety_net"],addons:[],killerAddons:[]},
    input:{autoHit:false},audio,settings:{sound:false,debug:false},onSnapshot:()=>{},onEnd:()=>{},
  });
  try {
    survivorGame.time=100;
    survivorGame.killer.mods=computeModifiers([]);
    const s=survivorGame.playerSurvivor, gen=survivorGame.generators[0];
    // Random opposing loadouts can block this generator at match start.
    // Exercise the perk math on a legal target, independently of that fixture.
    Object.assign(gen,{progress:50,blockedUntil:0,corruptBlocked:false,blockedPermanently:false});
    Object.assign(s,{x:gen.x,y:gen.y,repairTargetId:gen.id});
    I.startSkillCheck(survivorGame,s,gen);
    assert.ok(s.skillCheck.bonusZoneWidth>0,"Original Great-check perks must expose a usable Great zone");
    I.resolveSkillCheck(survivorGame,s,true,true);
    near(gen.progress,58);
    I.startSkillCheck(survivorGame,s,gen);
    I.resolveSkillCheck(survivorGame,s,false);
    near(gen.progress,47);
    near(originalFactor(survivorGame,s,"skillZone",{gen}),1.35);
    const t=survivorGame.survivors.find(x=>x!==s), hook=survivorGame.hooks[0];
    t.mods=computeModifiers([]);
    Object.assign(t,{status:"hooked",hookId:hook.id,hookStage:1,hookTimer:30,x:hook.x,y:hook.y});
    hook.survivorId=t.id;
    survivorGame.killer.x=hook.x+800;survivorGame.killer.y=hook.y;
    I.rescueSurvivor(survivorGame,s,t);
    near(t.healProgress,.2);
    near(t.hitProtectionUntil,survivorGame.time+6);
  } finally { survivorGame.destroy(); }
  console.log("PASS: actual player/AI skill checks, generator damage, Hex Totems, aura marks, repair speed, hit resolution and rescue perks");

  const rushGame = new Game({
    canvas: null, config: { mode: "killer", killerType: "stalker", perks: [], addons: [], killerAddons: [] },
    input: { autoHit: false, getMove: () => ({x: 1, y: 0}) },
    audio: new Proxy({}, { get: () => () => {} }),
    settings: { sound: false, debug: false }, onSnapshot: () => {}, onEnd: () => {},
  });
  try {
    const k = rushGame.killer;
    assert.equal(rushGame.rushCharges(k), 2);
    assert.equal(rushGame.startLunge(k, { mobilityOnly: true }), true);
    assert.equal(k.abilityState.phase, "windup");
    assert.equal(k.abilityState.mobilityOnly, true);
    assert.equal(rushGame.rushCharges(k), 1);
    assert.equal(rushGame.startLunge(k), false, "Active Rush must prevent additional activation");
    const x = k.x, y = k.y;
    rushGame.updateKiller(0.01);
    assert.equal(k.x, x, "Rush warning must not move the killer");
    assert.equal(k.y, y);
    // Advance to dash without modifying the recharge schedule.
    k.abilityState.phase = "dash";
    k.abilityState.timer = 0.001;
    const hits = k.stats.hits;
    rushGame.updateKiller(0.01);
    assert.equal(k.stats.hits, hits, "Mobility Rush cannot register an attack");
    assert.equal(k.attack.recoveryKind, "mobility");
    k.attack.phase = "ready"; k.attack.timer = 0; k.attack.cooldown = 0;
    rushGame.updateRushRecharge(k, 3 - 0.02);
    assert.equal(rushGame.startLunge(k), true);
    assert.equal(rushGame.rushCharges(k), 0);
    assert.ok(k.abilityCooldown > 0);
    k.abilityState = null;
    assert.equal(rushGame.startLunge(k), false);
    rushGame.updateRushRecharge(k, rushGame.killerDef.ability.cooldown - 3 + 0.01);
    assert.equal(rushGame.rushCharges(k), 1, "Only the first spent charge should return");
    assert.equal(k.abilityCooldown, 0, "One available charge must permit power use");
    rushGame.updateRushRecharge(k, 3);
    assert.equal(rushGame.rushCharges(k), 2);
    assert.equal(k.stats.rushMobilityUses, 1);
    assert.equal(k.stats.rushAttacks, 1);
  } finally { rushGame.destroy(); }
  console.log("PASS: Shadow Rush independent recharge and mobility mode");
  const frameInput = new Input();
  const frameGame = new Game({ canvas:null,config:{mode:"survivor",killerType:"stalker",perks:[],addons:[],killerAddons:[]},input:frameInput,audio:null,settings:{sound:false,debug:false},onSnapshot:()=>{},onEnd:()=>{} });
  const raf=globalThis.requestAnimationFrame;
  try {
    globalThis.requestAnimationFrame=()=>1;
    frameGame.running=true; frameGame.last=100; frameGame.acc=0;
    let presses=0;
    frameGame.update=()=>{if(frameInput.consumePressed("primary"))presses++;};
    frameInput.press("primary");
    frameGame.frame(105);
    assert.equal(frameInput.pressed.primary,true,"Render-only frame must preserve pending input");
    frameGame.frame(120);
    assert.equal(presses,1,"Next simulation step must consume input exactly once");
    frameInput.handleKeyDown({key:"2",target:{tagName:"BODY"},repeat:false});
    assert.equal(frameInput.consumePressed("perk_clairvoyance"),true);
    frameGame.setPaused(true);
    assert.equal(frameInput.isHeld("perk_clairvoyance"),false,"Pause must reset held inputs");
  } finally { frameGame.raf=null; frameGame.destroy(); globalThis.requestAnimationFrame=raf; }
  console.log("PASS: fixed-step input and pause reset");
  console.log("Nightfall command showcase regression tests passed: all 13 commands activate; 12 toggles reset; instant_gens completes and powers all seven generators.");
} finally {
  await vite.close();
}
