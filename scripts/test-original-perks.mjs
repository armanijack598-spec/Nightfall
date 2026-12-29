import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  ORIGINAL_PERKS, ORIGINAL_HEX_IDS, originalEvent, originalFactor, originalFlag,
  originalMarked, originalActive, originalPerkHUD, originalRegression,
  originalKillerAura, originalSurvivorAura, originalSurvivorHaste, originalHasGreat,
} from "../src/game/originalPerks.js";

const close = (actual, expected, msg) => assert.ok(Math.abs(actual-expected)<1e-8, msg || `Expected ${expected}, got ${actual}`);
const survivor = (id,x=30) => ({id,x,y:0,kind:"survivor",status:"healthy",vx:0,vy:0,statusEffects:{},healProgress:0,mods:{originalPerks:[]}});
const generator = (id,x=20) => ({id,x,y:0,progress:75,repairingIds:[],regressionEvents:0,regressing:true,blockedUntil:0});
const checks = new Set();
function check(id, test) {
  assert.ok(ORIGINAL_PERKS[id],id);
  const role=ORIGINAL_PERKS[id].role;
  const s=survivor("s",0), t=survivor("t",80), u=survivor("u",140);
  const k={id:"k",x:0,y:0,kind:"killer",status:"idle",mods:{originalPerks:[]}};
  const a=role==="survivor"?s:k;
  a.isPlayer=true;
  a.mods.originalPerks=[id];
  const g={time:100,playerMods:s.mods,killer:k,survivors:[s,t,u],generators:[generator("g1"),generator("g2",110),generator("g3",160)],gates:[{id:"left",x:20,y:0,progress:.6,open:false},{id:"right",x:200,y:0,progress:.5,open:false}],powerOn:false,
    hexes:new Set(ORIGINAL_HEX_IDS),isHexActive(id){return this.hexes.has(id);},
    applyStatusEffect(actor,e,d){actor.statusEffects[e]=Math.max(actor.statusEffects[e]||0,d);}};
  const evt=(type,c={})=>originalEvent(g,a,type,c);
  const factor=(ch,c={})=>originalFactor(g,a,ch,c);
  const flag=(f,c={})=>originalFlag(g,a,f,c);
  const step=n=>g.time+=n;
  const [gen,gen2,gen3]=g.generators;
  test({g,a,s,t,u,k,gen,gen2,gen3,evt,factor,flag,step});
  checks.add(id);
}
check("field_mechanic",({gen,gen2,gen3,evt,step})=>{
  evt("repair_start",{gen});evt("repair_start",{gen:gen2});evt("skill",{gen:gen2,success:true});close(gen2.progress,78);
  evt("repair_start",{gen:gen3});evt("skill",{gen:gen3,success:true});close(gen3.progress,75);step(25);evt("repair_start",{gen});evt("skill",{gen,success:true});close(gen.progress,78);
});
check("combat_medic",({evt,factor,step,t})=>{close(factor("heal"),1);evt("revive",{target:t});close(factor("heal"),1.3);step(15);close(factor("heal"),1);});
check("lightfoot",({evt,flag,step})=>{evt("vault",{type:"pallet"});assert.equal(flag("scratchHidden"),false);evt("vault",{type:"window"});assert.ok(flag("scratchHidden"));step(4);assert.equal(flag("scratchHidden"),false);evt("vault",{type:"window"});assert.equal(flag("scratchHidden"),false);});
check("safe_hands",({evt,k,t})=>{t.status="injured";evt("rescue",{target:t});close(t.healProgress,0);k.x=600;evt("rescue",{target:t});close(t.healProgress,.2);evt("rescue",{target:t});close(t.healProgress,.2);});
check("quick_thinker",({evt,gen,factor,step})=>{evt("skill",{gen,success:false});close(factor("skillZone",{gen}),1.35);step(18);close(factor("skillZone",{gen}),1);});
check("ghost_walker",({s,factor})=>{s.vx=100;close(factor("scratchLife"),.25);s.vx=130;close(factor("scratchLife"),1);});
check("shadow_meld",({evt,flag,step})=>{evt("locker_exit",{hiddenFor:2});assert.equal(flag("scratchHidden"),false);evt("locker_exit",{hiddenFor:3});assert.ok(flag("scratchHidden")&&flag("gruntHidden"));step(6);assert.equal(flag("gruntHidden"),false);});
check("urban_evader",({factor,k})=>{close(factor("survivorMove",{running:false}),1.25);close(factor("survivorMove",{running:true}),1);k.x=400;close(factor("survivorMove",{running:false}),1);});
check("marathoner",({s,k,evt,factor,step})=>{k.x=500;s.vx=130;for(let i=0;i<5;i++){evt("tick",{dt:1});step(1);}close(factor("survivorMove",{running:true}),1);evt("tick",{dt:1});close(factor("survivorMove",{running:true}),1.06);step(8);close(factor("survivorMove",{running:true}),1);});
check("steady_hands",({gen,factor})=>{gen.repairingIds=["s"];close(factor("skillZone",{gen}),1.25);gen.repairingIds.push("t");close(factor("skillZone",{gen}),1);});
check("perfect_focus",({g,s,gen,factor})=>{assert.ok(originalHasGreat(g,s));close(factor("skillZone",{gen}),.85);close(factor("bonusZone",{gen}),1.6);gen.progress=49;close(factor("bonusZone",{gen}),1);});
check("all_or_nothing",({gen,evt,step})=>{evt("skill",{gen,success:true,bonus:true});close(gen.progress,79);evt("skill",{gen,success:true,bonus:true});close(gen.progress,79);evt("skill",{gen,success:false});close(gen.progress,76);step(18);evt("skill",{gen,success:true,bonus:true});close(gen.progress,80);});
check("iron_skin",({s,evt,factor,step})=>{s.status="injured";s.statusEffects.hindered=5;evt("pallet_stun");assert.ok(!s.statusEffects.hindered);close(factor("vault"),1.15);step(6);close(factor("vault"),1);});
check("self_medicate",({s,flag,factor})=>{assert.ok(flag("selfHeal"));close(factor("selfHeal"),.7);s.itemId="medkit";s.itemCharges=1;close(factor("selfHeal"),1);});
check("field_medic",({s,t,factor})=>{t.status="injured";close(factor("heal",{target:t}),1.35);t.healProgress=.5;close(factor("heal",{target:t}),1);s.status="injured";t.healProgress=0;close(factor("heal",{target:t}),1);});
check("sixth_sense",({g,s,evt,k,step})=>{k.x=400;evt("tick",{dt:.1});assert.equal(originalSurvivorAura(g,s),false);k.x=200;evt("tick",{dt:.1});assert.ok(originalSurvivorAura(g,s));step(3);assert.equal(originalSurvivorAura(g,s),false);});
check("glass_cannon",({s,gen,flag,factor})=>{assert.ok(flag("oneHitDown"));close(factor("repair",{gen}),1.18);close(factor("heal"),1.18);close(factor("gate"),1.18);s.status="injured";close(factor("repair",{gen}),1);});
check("quiet_step",({s,flag})=>{s.status="injured";s.vx=100;assert.ok(flag("gruntHidden"));s.vx=130;assert.equal(flag("gruntHidden"),false);assert.equal(flag("scratchHidden"),false);});
check("nimble_fingers",({factor})=>close(factor("toolboxCost"),.65));
check("hyperaware",({g,s,evt,step})=>{s.status="injured";evt("hit",{target:s});assert.ok(originalSurvivorAura(g,s));s.statusEffects.oblivious=2;assert.equal(originalSurvivorAura(g,s),false);delete s.statusEffects.oblivious;step(6);assert.equal(originalSurvivorAura(g,s),false);});
check("built_different",({s,evt,step})=>{s.status="injured";const w={type:"window",perkSpeed:1};evt("vault_start",w);close(w.perkSpeed,1);const p={type:"pallet",perkSpeed:1};evt("vault_start",p);close(p.perkSpeed,1.25);const p2={type:"pallet",perkSpeed:1};evt("vault_start",p2);close(p2.perkSpeed,1);step(20);evt("vault_start",p2);close(p2.perkSpeed,1.25);});
check("high_stakes",({gen,evt,factor})=>{gen.progress=80;close(factor("repair",{gen}),1.20);gen.progress=72;evt("skill",{gen,success:false,before:80});close(gen.progress,68);close(factor("repair",{gen}),1);});
check("safety_net",({g,t,evt})=>{t.hitProtectionUntil=g.time+4;t.unhookProtectionUntil=g.time+4;evt("rescue",{target:t});close(t.hitProtectionUntil,g.time+6);evt("rescue",{target:t});close(t.hitProtectionUntil,g.time+6);});
check("safe_harbor",({k,factor})=>{close(factor("recover"),1);k.x=400;close(factor("recover"),1.5);close(factor("crawl"),.9);});
check("last_breath",({s,evt,factor,step})=>{s.status="downed";evt("tick",{dt:.1});close(factor("crawl"),1.45);step(8);close(factor("crawl"),1);evt("tick",{dt:.1});close(factor("crawl"),1);});
check("rally_cry",({g,t,u,gen,evt,step})=>{u.x=900;evt("gen_complete",{gen});close(originalSurvivorHaste(g,t),1.1);close(originalSurvivorHaste(g,u),1);step(5);close(originalSurvivorHaste(g,t),1);});
check("circuit_medic",({gen,evt,t})=>{evt("skill",{gen,success:true});close(gen.progress,75);evt("heal",{target:t});evt("skill",{gen,success:true});close(gen.progress,79);evt("skill",{gen,success:true});close(gen.progress,79);});
check("quick_repair",({gen,gen2,evt,factor,step})=>{evt("repair_start",{gen});close(factor("repair",{gen}),1.25);step(5);close(factor("repair",{gen}),1);step(22);evt("repair_start",{gen});close(factor("repair",{gen}),1);evt("repair_start",{gen:gen2});close(factor("repair",{gen:gen2}),1.25);close(factor("repair",{gen}),1);});
check("last_resort",({s,evt})=>{s.hookStage=2;s.hookTimer=8;s.status="hooked";evt("hook_tick");close(s.hookTimer,20);s.hookTimer=7;evt("hook_tick");close(s.hookTimer,7);});
check("predator_instinct",({g,k,t,s,u,evt,step})=>{s.status="downed";evt("hit",{target:s});assert.ok(originalKillerAura(g,k,t));assert.equal(originalKillerAura(g,k,u),false);step(4);assert.equal(originalKillerAura(g,k,t),false);});
check("savage_pursuit",({s,evt,factor,step})=>{evt("survivor_vault",{target:s});close(factor("killerMove"),1.05);step(4);close(factor("killerMove"),1);});
check("hex_overgrowth",({g,gen,gen2,gen3,evt})=>{evt("kick",{gen});close(originalRegression(g,gen2),.25);close(originalRegression(g,gen3),0);g.hexes.delete("hex_overgrowth");close(originalRegression(g,gen2),0);});
check("heavy_hand",({evt,factor})=>{evt("stunned");close(factor("breakPallet"),1.30);evt("pallet_break",{pallet:{x:0,y:0}});close(factor("breakPallet"),1);});
check("closing_distance",({s,t,evt,factor})=>{evt("hit",{target:s});close(factor("killerMove"),1);evt("hit",{target:t});close(factor("killerMove"),1.06);});
check("hex_last_light",({g,k,s,t,evt})=>{t.x=900;evt("power");assert.ok(originalKillerAura(g,k,s));assert.equal(originalKillerAura(g,k,t),false);g.hexes.delete("hex_last_light");assert.equal(originalKillerAura(g,k,s),false);});
check("keen_senses",({g,k,t,s,gen,evt})=>{t.vx=130;evt("kick",{gen});assert.ok(originalKillerAura(g,k,t));assert.equal(originalKillerAura(g,k,s),false);});
check("lockdown",({g,gen,evt})=>{evt("kick",{gen,before:70});close(gen.blockedUntil,g.time+5);});
check("chain_hunt",({g,k,s,t,evt})=>{s.status="hooked";t.repairTargetId="g1";evt("hook",{target:s});assert.ok(originalKillerAura(g,k,t));});
check("scorched_circuit",({g,gen,evt,step})=>{evt("kick",{gen});close(originalRegression(g,gen),.3);gen.regressing=false;close(originalRegression(g,gen),0);gen.regressing=true;step(10);close(originalRegression(g,gen),0);});
check("pressure_valve",({gen,evt,step})=>{evt("gen_complete");evt("kick",{gen});close(gen.progress,72);evt("kick",{gen});close(gen.progress,72);step(25);evt("gen_complete");evt("kick",{gen});close(gen.progress,69);});
check("clinical_instinct",({g,k,t,s,evt,step})=>{s.healingTargetId=t.id;evt("hook",{target:t});assert.ok(originalKillerAura(g,k,s)&&originalKillerAura(g,k,t));step(12);assert.equal(originalKillerAura(g,k,s),false);});
check("cruel_calibration",({gen,gen2,evt,factor,step})=>{evt("kick",{gen});close(factor("killerSkillZone",{gen}),.8);close(factor("killerSkillZone",{gen:gen2}),1);step(12);close(factor("killerSkillZone",{gen}),1);});
check("rattled_nerves",({s,t,evt,factor})=>{evt("survivor_vault",{target:s});close(factor("killerSkillSweep",{survivor:s}),1.2);close(factor("killerSkillSweep",{survivor:t}),1);});
check("splintered_maul",({evt,factor})=>{evt("pallet_break");close(factor("stunDuration"),.8);evt("stunned");close(factor("stunDuration"),1);});
check("demolition_order",({evt,factor,gen})=>{evt("pallet_break");close(factor("kickSpeed"),1.3);evt("kick",{gen});close(factor("kickSpeed"),1);});
check("aftershock",({gen,gen2,s,evt})=>{gen.repairingIds=["t"];evt("hit",{target:s});close(gen.progress,73);close(gen2.progress,75);});
check("gatekeeper_protocol",({g,factor,k})=>{close(factor("gatePressure",{gate:g.gates[0]}),.85);k.x=-300;close(factor("gatePressure",{gate:g.gates[0]}),1);});
check("blackout_clause",({g,k,s,t,gen,evt})=>{evt("kick",{gen});evt("repair_start",{gen,survivor:s});assert.ok(originalKillerAura(g,k,s));evt("repair_start",{gen,survivor:t});assert.equal(originalKillerAura(g,k,t),false);});
check("rust_and_ruin",({gen,evt})=>{gen.progress=20;evt("kick",{gen,before:25});close(gen.progress,17.5);evt("kick",{gen,before:25});close(gen.progress,17.5);});
check("last_barrier",({g,k,evt,factor,step})=>{evt("power");close(factor("breakPallet"),1.3);close(factor("vault"),1.3);step(20);evt("power");close(factor("vault"),1);assert.ok(originalPerkHUD(g,k,"last_barrier").spent);});
check("false_start",({g,gen,factor})=>{g.time=10;gen.repairingIds=["s"];close(factor("repairPressure",{gen}),.88);g.time=36;close(factor("repairPressure",{gen}),1);});
check("surgical_pressure",({s,evt})=>{s.status="injured";evt("hit",{target:s,previous:"healthy"});close(s.statusEffects.mangled,20);});
check("fracture_point",({evt,factor})=>{evt("pallet_drop",{pallet:{x:0,y:0},stunned:true});close(factor("vault",{type:"window"}),1);evt("pallet_drop",{pallet:{x:0,y:0},stunned:false});close(factor("vault",{type:"window"}),1.25);close(factor("vault",{type:"pallet"}),1);});
check("generator_tax",({gen,gen2,gen3,evt,g,k})=>{evt("kick",{gen});evt("kick",{gen});assert.equal(originalPerkHUD(g,k,"generator_tax").stacks,1);evt("kick",{gen:gen2});evt("kick",{gen:gen3});close(gen3.progress,72);assert.equal(originalPerkHUD(g,k,"generator_tax").stacks,0);});
check("locked_out",({g,evt})=>{evt("gate_open",{gate:g.gates[0]});close(g.gates[1].progress,.4);evt("gate_open",{gate:g.gates[0]});close(g.gates[1].progress,.4);});
check("pressure_spike",({gen,evt,factor,step})=>{evt("skill_other",{gen,success:false});close(factor("killerMove"),1.05);step(5);close(factor("killerMove"),1);});
check("iron_rebuke",({g,k,s,evt,step})=>{evt("pallet_stun",{target:s});assert.ok(originalKillerAura(g,k,s));step(6);assert.equal(originalKillerAura(g,k,s),false);});
check("wrecking_crew",({gen,gen2,evt})=>{evt("pallet_break",{pallet:{x:0,y:0}});close(gen.progress,73);close(gen2.progress,75);});
check("hex_static",({g,k,s,t,gen,evt})=>{evt("skill_other",{gen,survivor:s,success:false});assert.ok(originalKillerAura(g,k,t));g.hexes.delete("hex_static");assert.equal(originalKillerAura(g,k,t),false);});
check("closed_circuit",({gen,factor})=>{gen.repairingIds=["s"];close(factor("repairPressure",{gen}),1);gen.repairingIds.push("t");close(factor("repairPressure",{gen}),.88);});
check("triage_hunter",({g,k,s,t,evt})=>{evt("heal_other",{survivor:s,target:t});assert.ok(originalKillerAura(g,k,s));assert.equal(originalKillerAura(g,k,t),false);});
check("pressure_bomb",({gen,gen2,gen3,evt})=>{evt("kick",{gen,before:70});close(gen2.progress,73);close(gen3.progress,73);});
check("hex_dread",({g,s,t,evt,factor})=>{evt("survivor_vault",{target:s});close(factor("repairPressure",{survivor:s}),.88);close(factor("healPressure",{survivor:s}),.88);close(factor("healPressure",{survivor:t}),1);g.hexes.delete("hex_dread");close(factor("repairPressure",{survivor:s}),1);});
check("hard_reset",({g,gen,evt,step})=>{gen.blockedUntil=g.time+1.2;evt("skill_other",{gen,success:false});close(gen.blockedUntil,g.time+3.2);step(30);gen.blockedUntil=g.time+20;evt("skill_other",{gen,success:false});close(gen.blockedUntil,g.time+20);});
check("breach_protocol",({g,s,evt})=>{g.powerOn=true;evt("hit",{target:s});close(g.gates[0].progress,.45);close(g.gates[1].progress,.5);});
assert.deepEqual([...checks].sort(),Object.keys(ORIGINAL_PERKS).sort(),"Every original perk must have a behavioral test");

// Verify the actual catalogue, original-only modifiers and independent actor states.
const catalogueText=await readFile(new URL("../src/game/perks.js",import.meta.url),"utf8");
const source=await readFile(new URL("../src/game/sourceCatalogue.json",import.meta.url),"utf8");
const inlined=catalogueText.replace('import sourceCatalogue from "./sourceCatalogue.json";','const sourceCatalogue='+source+';').replace('"./originalPerks.js"',JSON.stringify(new URL("../src/game/originalPerks.js",import.meta.url).href));
const {ALL_PERKS,computeModifiers}=await import("data:text/javascript,"+encodeURIComponent(inlined));
assert.equal(ALL_PERKS.length,121);
assert.equal(ALL_PERKS.filter(p=>p.effects.originalPerk).length,65);
assert.equal(ALL_PERKS.filter(p=>p.source==="original").length,65);
for(const [id,r] of Object.entries(ORIGINAL_PERKS)){
  const perk=ALL_PERKS.find(p=>p.id===id);
  assert.equal(perk.role,r.role);assert.equal(perk.implemented,true);
  assert.deepEqual(perk.effects,{originalPerk:id});
  assert.deepEqual(computeModifiers([id,id]).originalPerks,[id],"Duplicate IDs must not duplicate triggers");
}
const a=survivor("a"),b=survivor("b");a.mods=computeModifiers(["lightfoot"]);b.mods=computeModifiers(["lightfoot"]);
const g={time:10,killer:{id:"k",kind:"killer",mods:computeModifiers([])}};
originalEvent(g,a,"vault",{type:"window"});
assert.ok(originalFlag(g,a,"scratchHidden"));assert.equal(originalFlag(g,b,"scratchHidden"),false,"Bots and players must not share cooldown state");
const fresh=survivor("fresh");fresh.mods=computeModifiers(["lightfoot"]);assert.equal(originalFlag(g,fresh,"scratchHidden"),false);
assert.equal(computeModifiers(["last_resort"]).unbreakable,false,"Last Resort no longer grants an extra recovery");
assert.equal(computeModifiers(["iron_skin"]).extraHit,false,"Iron Skin no longer absorbs an extra hit");
console.log("PASS: 65 original perk behavior tests, catalogue coverage, cooldown isolation, Hex cleansing, and reference loadout separation.");
