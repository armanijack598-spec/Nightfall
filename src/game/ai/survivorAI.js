// Utility-based AI for survivor bots. Four archetypes with distinct priorities.
import { SURVIVOR_BASE } from "../config";
import { rememberEntity, recallEntity, scoreSurvivorThreat } from "./yukaTactics";
import { findPath, followPath, setPath, hasLOS, pathClear, randomFloorNear } from "../navigation";
import { nextSearchPoint, markSearchPoint } from "./objectiveSearch";
import {
  dist,
  dropPallet,
  dropCarried,
  startVault,
  enterLocker,
  exitLocker,
  survivorSeesKiller,
} from "../interactions";

const TAU = Math.PI * 2;

function palletSide(pallet, x, y) {
  const value = pallet.dir === "h" ? y - pallet.y : x - pallet.x;
  return value > 5 ? 1 : value < -5 ? -1 : 0;
}
function canDropPalletForThreat(pallet, survivor, killer) {
  if (!killer) return false;
  if (dist(killer.x, killer.y, pallet.x, pallet.y) < SURVIVOR_BASE.palletStunRadius) return true;
  const survivorSide = palletSide(pallet, survivor.x, survivor.y);
  const killerSide = palletSide(pallet, killer.x, killer.y);
  return survivorSide !== 0 && killerSide !== 0 && survivorSide !== killerSide && dist(killer.x, killer.y, pallet.x, pallet.y) < SURVIVOR_BASE.palletStunRadius + 12;
}

const DBD_UNITS_PER_METER = 28;
const DBD_CHASE_END_DISTANCE = 18 * DBD_UNITS_PER_METER;
const DBD_LOST_SIGHT_SECONDS = 8;
function freshKnown(game, s) {
  const kk = recallEntity(s.ai.killerMemory, game.killer, game.time) || s.ai.knownKiller;
  if (!kk) return null;
  const age = game.time - kk.t;
  if (age > DBD_LOST_SIGHT_SECONDS) return null;
  if (s.inLockerId && game.time - (s.inLockerSince || game.time) >= 5) return null;
  const killer = game.killer;
  if (killer && dist(s.x, s.y, killer.x, killer.y) > DBD_CHASE_END_DISTANCE) return null;
  return kk;
}

export function updateSurvivorAI(game, s, dt) {
  const p = s.archetype;
  if (!p) return;
  const ai = s.ai;

  if (s.status === "carried" && game.killer?.carryingId === s.id) {
    s.wiggle = Math.min(1, (s.wiggle || 0) + dt * 0.07);
    if (s.wiggle >= 1) dropCarried(game, game.killer, "wiggle");
  }
  if (s.status === "hooked" && (!s.isPlayer || game.config?.simulationAI) && s.hookStage === 2 && (s.selfUnhookAttempts || 0) < 3 && s.hookTimer > 0 && game.time >= (s.nextSelfUnhookAt || 0)) {
    game.attemptSelfUnhook(s);
  }
  if (s.status === "hooked" || s.status === "carried" || s.status === "sacrificed" || s.status === "escaped") {
    s.repairTargetId = null;
    s.rescueTargetId = null;
    s.reviveTargetId = null;
    s.healingTargetId = null;
    s.selfHealing = false;
    s.recovering = false;
    s.openingGateId = null;
    return;
  }

  // ---- perception: only what this survivor can see/hear, plus team callouts ----
  ai.knownGeneratorIds = game.generators.map((gen) => gen.id);
  ai.knownGateIds=ai.knownGateIds||[];
  for(const gate of game.gates)if(dist(s.x,s.y,gate.x,gate.y)<280&&hasLOS(game.map,s.x,s.y,gate.x,gate.y)&&!ai.knownGateIds.includes(gate.id))ai.knownGateIds.push(gate.id);
  if(game.hatch?.open&&dist(s.x,s.y,game.hatch.x,game.hatch.y)<240&&hasLOS(game.map,s.x,s.y,game.hatch.x,game.hatch.y))ai.knownHatch={x:game.hatch.x,y:game.hatch.y,t:game.time};
  const killer = game.killer;
  if (killer) {
    const d = dist(s.x, s.y, killer.x, killer.y);
    let sees = false;
    if (d < 170) sees = true;
    else if (d < 340 && hasLOS(game.map, s.x, s.y, killer.x, killer.y)) sees = true;
    if (sees) {
      ai.knownKiller = { x: killer.x, y: killer.y, t: game.time };
      rememberEntity(ai, "killerMemory", killer, killer.x, killer.y, game.time);
      ai.lastSeenKillerAt = game.time;
      if (p.id === "team") {
        game.sharedKiller = { x: killer.x, y: killer.y, t: game.time };
      }
    } else if (game.sharedKiller && game.time - game.sharedKiller.t < 3.5 && (!ai.knownKiller || game.sharedKiller.t > ai.knownKiller.t)) {
      ai.knownKiller = { x: game.sharedKiller.x, y: game.sharedKiller.y, t: game.sharedKiller.t };
    }
  }

  // Active Dead Hard: trigger only while evading an imminent attack, never just because the Killer is nearby.
  if ((s.perkIds || []).includes("dead_hard") &&
      (s.status === "healthy" || s.status === "injured") &&
      game.time >= (s.deadHardReadyAt || 0) && killer && !s.vault && !s.inLockerId) {
    const kd = dist(s.x, s.y, killer.x, killer.y);
    const movingToEvade = ai.action === "flee" || Math.hypot(s.vx || 0, s.vy || 0) > 20;
    const attackThreat = movingToEvade && killer.attack?.phase === "windup" && kd < 112;
    const lungeThreat = movingToEvade && killer.abilityState?.type === "lunge" && kd < 142;
    const attackAngle = Math.atan2(s.y - killer.y, s.x - killer.x) - killer.facing;
    const angleDiff = Math.atan2(Math.sin(attackAngle), Math.cos(attackAngle));
    const facingThreat = movingToEvade && kd < 78 && Math.abs(angleDiff) < 0.85;
    if (attackThreat || lungeThreat || facingThreat) {
      s.hitProtectionUntil = game.time + 0.5;
      s.deadHardReadyAt = game.time + 30;
      s.stats.abilityUses = (s.stats.abilityUses || 0) + 1;
      game.pushMessage(`${s.name} used Dead Hard`);
    }
  }

  if (s.mods?.chaseHaste > 0 && killer) {
    const chaseDistance = dist(s.x, s.y, killer.x, killer.y);
    if (chaseDistance < 300 && game.time >= (s.chasePerkReadyAt || 0) && !game.hasStatusEffect?.(s, "exhausted")) {
      s.hasteUntil = game.time + (s.mods.chaseHasteTime || 2.5);
      game.applyStatusEffect?.(s, "haste", s.mods.chaseHasteTime || 2.5);
      s.hasteMult = s.mods.chaseHaste;
      s.chasePerkReadyAt = game.time + (s.mods.chaseCooldown || 45);
      game.applyStatusEffect?.(s, "exhausted", s.mods.chaseCooldown || 45);
    }
  }

  ai.thinkTimer -= dt;
  if (ai.thinkTimer <= 0) {
    ai.thinkTimer = 0.3 + Math.random() * 0.08;
    decide(game, s);
  }
  execute(game, s, dt);
}

function decide(game, s) {
  const p = { ...s.archetype };
  const ai = s.ai;
  const time = game.time;
  if(game.gensDone>=5&&!ai.endgameRole)ai.endgameRole=Math.random()<0.5?"savior":"survivalist";
  if (s.metaBuildType === "chase") { p.id = "aggressive"; p.fleeAt = Math.min(p.fleeAt, 205); p.threatRadius = Math.max(p.threatRadius, 270); p.hideBonus = 0; }
  if (s.metaBuildType === "loop") { p.id = "aggressive"; p.fleeAt = Math.min(p.fleeAt, 185); p.threatRadius = Math.max(p.threatRadius, 250); p.palletHungry = true; p.hideBonus = 0; }
  if (s.metaBuildType === "heal") { p.healPriority *= 1.65; p.repairWeight *= 0.72; }
  if (s.metaBuildType === "repair") { p.repairWeight *= 1.5; p.healPriority *= 0.72; }
  if (s.metaBuildType === "rescue") { p.rescuePriority *= 1.6; p.healPriority *= 1.15; p.repairWeight *= 0.8; }

  if (s.status === "downed") {
    if (game.hatch?.open && ai.knownHatch && game.survivors.filter((sv) => sv.status !== "escaped" && sv.status !== "sacrificed").length === 1) {
      ai.action = "escape_hatch";
      return;
    }
    ai.action = "recover";
    return;
  }
  if(game.hatch?.open&&ai.knownHatch&&game.survivors.filter(sv=>sv.status!=="escaped"&&sv.status!=="sacrificed").length===1){ai.action="escape_hatch";ai.target={type:"hatch"};return;}
  if(game.hatch?.open&&!ai.knownHatch&&game.survivors.filter(sv=>sv.status!=="escaped"&&sv.status!=="sacrificed").length===1){ai.action="search_hatch";return;}
  if (s.status !== "healthy" && s.status !== "injured") {
    ai.action = "idle";
    return;
  }
  if (s.inLockerId) {
    ai.action = "hide";
    return;
  }

  // Endgame escape is the default once a locally known open gate is available.
  // Status effects (including infection/implants), archetype, and optional
  // objectives must not delay an otherwise viable escape.
  const kk = freshKnown(game, s);
  if (game.gensDone >= 5) {
    const openGates = game.gates.filter((gate) =>
      gate.open && ai.knownGateIds?.includes(gate.id)
    );
    if (openGates.length) {
      const gate = openGates.slice().sort((a, b) => {
        const score = (g) => {
          const survivorDistance = dist(s.x, s.y, g.x, g.y);
          const killerDistance = kk ? dist(g.x, g.y, kk.x, kk.y) : 500;
          // Prefer a reachable nearby gate, with a meaningful bonus for
          // gates farther from the last known Killer position.
          return survivorDistance - Math.min(260, Math.max(0, killerDistance - 120)) * 0.42;
        };
        return score(a) - score(b);
      })[0];
      ai.gateSearchPoint = null;
      ai.gateSearchSide = null;
      ai.action = "escape";
      ai.targetId = gate.id;
      ai.target = { type: "gate", id: gate.id };
      ai.escapeCommittedAt = time;
      return;
    }
  }
  let threatDist = kk ? dist(s.x, s.y, kk.x, kk.y) : Infinity;
  const killer = game.killer;
  if (killer && killer.carryingId) threatDist += 170; // carrying survivors can't attack
  const threatScore = kk
    ? scoreSurvivorThreat(threatDist, time - kk.t < 1.5, !!killer?.carryingId)
    : 0;
  const panic = threatDist < p.fleeAt || threatScore >= 68;
  const danger = threatDist < p.threatRadius || threatScore >= 38;

  if (danger && !panic && p.hideBonus > 0.4 && kk) {
    const cover = computeFleePoint(game, s, kk);
    if (!hasLOS(game.map, kk.x, kk.y, cover.x, cover.y) && dist(s.x, s.y, cover.x, cover.y) > 42) {
      ai.action = "flee";
      ai.fleeUntil = time + 1.35;
      ai.fleePoint = cover;
      ai.path = null;
      ai.pathTimer = 0;
      return;
    }
  }

  if(panic&&game.gensDone>=5&&ai.endgameRole==="survivalist"){
    const known=game.gates.filter(g=>ai.knownGateIds?.includes(g.id));
    const open=known.filter(g=>g.open);
    if(open.length){
      const gate=open.slice().sort((a,b)=>kk?dist(b.x,b.y,kk.x,kk.y)-dist(a.x,a.y,kk.x,kk.y):dist(s.x,s.y,a.x,a.y)-dist(s.x,s.y,b.x,b.y))[0];
      ai.action="escape";ai.targetId=gate.id;ai.target={type:"gate",id:gate.id};return;
    }
    const side=known.length?known.slice().sort((a,b)=>dist(s.x,s.y,a.x,a.y)-dist(s.x,s.y,b.x,b.y))[0].side:(s.x<(game.worldW||3584)/2?"left":"right");
    ai.preferredGateSide=side==="left"?"right":"left";
    ai.action="flee";ai.fleeUntil=time+2.2;ai.fleePoint=kk?computeFleePoint(game,s,kk):null;ai.path=null;return;
  }
  if (panic) {
    ai.action = "flee";
    ai.fleeUntil = time + 2.2;
    ai.fleePoint = null;
    ai.path = null;
    return;
  }
  if (ai.action === "flee" && time < (ai.fleeUntil || 0)) {
    return; // keep running to safety for a beat
  }

  // An implanted Survivor must create space before searching a Removal Station.
  // Do not let the removal objective override nearby Killer danger.
  if (s.hasImplant && kk && threatDist < Math.max(280, p.threatRadius)) {
    ai.action = "flee";
    ai.fleeUntil = time + 1.5;
    ai.fleePoint = null;
    ai.path = null;
    return;
  }

  if (s.hasImplant && s.status !== "hooked" && s.status !== "carried") {
    const candidates = game.removalBoxes.filter((b) => !(s.implantSearched || []).includes(b.id));
    const box = candidates.slice().sort((a, b) => dist(s.x, s.y, a.x, a.y) - dist(s.x, s.y, b.x, b.y))[0];
    ai.action = "remove_implant"; ai.target = box ? { type: "removalBox", id: box.id } : null;
    return;
  }

  if(game.gensDone>=5&&ai.endgameRole==="savior"){
    const hooked=game.survivors.find(o=>o.id!==s.id&&o.status==="hooked");
    if(hooked){const key=hooked.id+":"+hooked.hookStage;if(ai.endgameRescueKey!==key){const high=(hooked.hookTimer||0)>12;const chance=hooked.hookStage<=1?0.90:(high?0.70:0.40);ai.endgameRescueKey=key;ai.endgameRescue=Math.random()<chance;}if(ai.endgameRescue){ai.action="rescue";ai.targetId=hooked.id;ai.target={type:"survivor",id:hooked.id};return;}}
  }
  // ---- Endgame: locally discovered gate search and escape ----
  if(game.gensDone>=5){
    const knownGates=game.gates.filter(g=>ai.knownGateIds.includes(g.id));
    const openGates=knownGates.filter(g=>g.open);
    let gate=null;
    if(openGates.length){
      gate=openGates.slice().sort((a,b)=>{
        if(ai.endgameRole==="survivalist"&&kk)return dist(b.x,b.y,kk.x,kk.y)-dist(a.x,a.y,kk.x,kk.y);
        return dist(s.x,s.y,a.x,a.y)-dist(s.x,s.y,b.x,b.y);
      })[0];
    }else if(knownGates.length){
      gate=knownGates.slice().sort((a,b)=>{
        if(ai.endgameRole==="survivalist"&&ai.preferredGateSide)return (a.side===ai.preferredGateSide?-1:1)-(b.side===ai.preferredGateSide?-1:1);
        return dist(s.x,s.y,a.x,a.y)-dist(s.x,s.y,b.x,b.y);
      })[0];
    }
    if(gate){ai.gateSearchPoint=null;ai.gateSearchSide=null;ai.action="escape";ai.targetId=gate.id;ai.target={type:"gate",id:gate.id};return;}
    const side=ai.preferredGateSide||null;
    if(!ai.gateSearchPoint||ai.gateSearchSide!==side){ai.gateSearchPoint=nextSearchPoint(game,s,ai,"gates",side,game.getPathOpts());ai.gateSearchSide=side;}
    ai.action="search_gate";return;
  }

  // ---- Rescue hooked allies ----
  const hooked = game.survivors.filter(o=>o.id!==s.id&&o.status==="hooked"&&!(game.gensDone>=5&&ai.endgameRole==="savior"&&ai.endgameRescue===false));
  if (hooked.length > 0) {
    hooked.sort((a, b) => a.hookTimer - b.hookTimer);
    for (const h of hooked) {
      const killerToHook = kk ? dist(kk.x, kk.y, h.x, h.y) : Infinity;
      const dangerAt = killerToHook < 230;
      const urgentHook = h.hookTimer < 9 || h.hookStage >= 2;
      const rescueRisk = dangerAt && (s.status === "injured" || killerToHook < 145) && !urgentHook;
      const otherAssigned = game.survivors.some(
        (o) =>
          o.id !== s.id &&
          o.archetype &&
          o.ai.action === "rescue" &&
          o.ai.targetId === h.id &&
          o.status !== "hooked" &&
          o.status !== "downed"
      );
      if (otherAssigned) continue;
      let score = p.rescuePriority * 70;
      if (s.status === "injured") score -= 16;
      if (dangerAt) score -= p.id === "aggressive" ? 30 : 62;
      if (rescueRisk) score -= 48;
      if (h.hookTimer < 13) score += 28;
      if (urgentHook && !rescueRisk) score += 18;
      if (p.id === "team") score += 12;
      if (score > 36) {
        ai.action = "rescue";
        ai.targetId = h.id;
        ai.target = { type: "survivor", id: h.id };
        return;
      }
    }
  }

  // ---- Revive downed allies ----
  const downed = game.survivors.filter((o) => o.id !== s.id && o.status === "downed");
  if (downed.length > 0) {
    downed.sort((a, b) => dist(s.x, s.y, a.x, a.y) - dist(s.x, s.y, b.x, b.y));
    for (const d of downed) {
      const dangerAt = kk && dist(kk.x, kk.y, d.x, d.y) < 220;
      const otherAssigned = game.survivors.some(
        (o) =>
          o.id !== s.id &&
          o.archetype &&
          o.ai.action === "revive" &&
          o.ai.targetId === d.id &&
          o.status !== "downed" &&
          o.status !== "hooked"
      );
      if (otherAssigned) continue;
      let score = (p.id === "team" ? 1.3 : p.id === "aggressive" ? 0.85 : 0.7) * 60;
      if (dangerAt) score -= p.id === "aggressive" ? 15 : 50;
      if (s.status === "injured") score -= 8;
      if (score > 34) {
        ai.action = "revive";
        ai.targetId = d.id;
        ai.target = { type: "survivor", id: d.id };
        return;
      }
    }
  }

  // ---- Healing ----
  if (!danger) {
    // Consider healing an injured teammate (team-oriented prefers this)
    let bestHeal = null;
    let bestHealScore = 42;
    for (const o of game.survivors) {
      if (o.id === s.id || o.status !== "injured") continue;
      if (game.hooks.some(h => dist(o.x,o.y,h.x,h.y) < 145 && (h.survivorId || time - (h.lastUnhookedAt || -999) < 25))) continue;
      const already = game.survivors.some(
        (x) => x.id !== s.id && x.id !== o.id && x.archetype && x.ai.action === "heal" && x.ai.targetId === o.id
      );
      if (already) continue;
      const d = dist(s.x, s.y, o.x, o.y);
      if (d > 420) continue;
      let sc = p.healPriority * 55 + (p.id === "team" ? 24 : 0) - d / 14;
      if (sc > bestHealScore) {
        bestHealScore = sc;
        bestHeal = o;
      }
    }
    if (bestHeal) {
      ai.action = "heal";
      ai.targetId = bestHeal.id;
      ai.target = { type: "survivor", id: bestHeal.id };
      return;
    }
    const unsafeSelfHealSpot = game.hooks.some(h => dist(s.x,s.y,h.x,h.y) < 145 && (h.survivorId || time - (h.lastUnhookedAt || -999) < 25));
    if (game.canSelfHeal(s) && p.healPriority * 50 > 20 && !unsafeSelfHealSpot) {
      ai.action = "heal";
      ai.targetId = s.id;
      ai.target = { type: "self" };
      return;
    }
  }

  // ---- Repair generators ----
  const gens=game.generators.filter(g=>!g.repaired&&g.blockedUntil<=time&&ai.knownGeneratorIds.includes(g.id));
  const unknownGens=game.generators.filter(g=>!g.repaired&&g.blockedUntil<=time&&!ai.knownGeneratorIds.includes(g.id));
  const activeWorker=o=>o.id!==s.id&&o.repairTargetId&&!["hooked","downed","carried","escaped","sacrificed"].includes(o.status);
  const allKnownStaffed=gens.length>0&&gens.every(g=>game.survivors.some(o=>activeWorker(o)&&o.repairTargetId===g.id));
  const committedGen=gens.find(g=>g.id===ai.repairGenId);
  const committedWorkers=committedGen?game.survivors.filter(o=>activeWorker(o)&&o.repairTargetId===committedGen.id).length:0;
  const committed=!!(committedGen&&ai.action==="repair"&&!danger&&(committedWorkers<1||committedGen.progress>=72));
  if(unknownGens.length>0&&(gens.length===0||(allKnownStaffed&&!committed))){
    if(!ai.generatorSearchPoint)ai.generatorSearchPoint=nextSearchPoint(game,s,ai,"generators",null,game.getPathOpts());
    ai.action="search_generator";return;
  }
  ai.generatorSearchPoint=null;
  if (gens.length > 0) {
    const safety = (g) => {
      let sc = 1;
      if (kk) {
        const dk = dist(g.x, g.y, kk.x, kk.y);
        if (dk < 190) sc *= 0.22;
        else if (dk < 310) sc *= 0.62;
      }
      const others = game.survivors.filter(
        (o) => o.id !== s.id && o.repairTargetId === g.id && o.status !== "hooked" && o.status !== "downed" && o.status !== "carried"
      ).length;
      // Spread the team across objectives: one helper is useful, a third
      // survivor is usually better spent progressing another generator.
      if (others === 1) sc *= 0.55;
      else if (others >= 2) sc *= 0.12;
      // Prefer a generator that is close to completion, but don't abandon
      // a nearly-finished objective merely because another is slightly closer.
      const progress=Math.max(0,Math.min(100,g.progress||0))/100;
      sc *= 1 + progress * 0.55;
      return sc;
    };
    let current = gens.find((g) => g.id === ai.repairGenId);
    if (current && !danger && ai.action === "repair") {
      // Keep committing to a safe generator, especially once meaningful
      // progress has been invested, rather than constantly re-evaluating it.
      const assignedElsewhere = game.survivors.filter(
        (o) => o.id !== s.id && o.repairTargetId === current.id &&
          o.status !== "hooked" && o.status !== "downed" && o.status !== "carried"
      ).length;
      if (assignedElsewhere < 1 || current.progress >= 72) {
        ai.targetId = current.id;
        ai.target = { type: "gen", id: current.id };
        return;
      }
    }
    let best = null;
    let bestScore = -1;
    for (const g of gens) {
      const d = dist(s.x, s.y, g.x, g.y);
      const progress=Math.max(0,Math.min(100,g.progress||0))/100;
      let score = (p.repairWeight * 100) / (60 + d) + progress * 0.35;
      score *= safety(g);
      if (score > bestScore) {
        bestScore = score;
        best = g;
      }
    }
    if (best) {
      ai.action = "repair";
      ai.repairGenId = best.id;
      ai.targetId = best.id;
      ai.target = { type: "gen", id: best.id };
      return;
    }
  }

  ai.action = "idle";
  ai.target = null;
}

function execute(game, s, dt) {
  const p = s.archetype;
  const ai = s.ai;
  const time = game.time;
  const opts = game.getPathOpts();

  // default: release all hold flags (AI re-applies when in position)
  s.hatchInteracting = false;
  s.repairTargetId = null;
  s.healingTargetId = null;
  s.rescueTargetId = null;
  s.reviveTargetId = null;
  s.selfHealing = false;
  s.recovering = false;
  s.openingGateId = null;
  s.removingImplant = false;

  if (s.vault) return;

  // ---- Downed: self-recovery + crawl away from a nearby killer ----
  if (s.status === "downed") {
    const onlySurvivor = game.survivors.filter((sv) => sv.status !== "escaped" && sv.status !== "sacrificed").length === 1;
    if(game.hatch?.open&&onlySurvivor&&ai.knownHatch){
      if(dist(s.x,s.y,ai.knownHatch.x,ai.knownHatch.y)<46){s.hatchInteracting=true;s.vx=0;s.vy=0;}
      else navigate(game,s,ai.knownHatch.x,ai.knownHatch.y,SURVIVOR_BASE.crawlSpeed*(s.mods?.crawlSpeed||1),dt,opts);
      return;
    }
    s.recovering = true;
    const kk = freshKnown(game, s);
    const killerNear = kk && dist(s.x, s.y, kk.x, kk.y) < 240;
    // If the Killer is closing in, crawl toward a nearby loop so a teammate has
    // a better chance to get a pallet save, or so the down happens beyond a window.
    if (time >= (s.pinnedUntil || 0) && killerNear) {
      const anchors = [
        ...game.pallets.filter((pl) => pl.state !== "broken").map((pl) => ({ ...pl, kind: "pallet" })),
        ...game.windows.map((win) => ({ ...win, kind: "window" })),
      ].filter((a) => dist(s.x, s.y, a.x, a.y) < 155);
      let crawlTarget = null;
      let bestScore = -Infinity;
      for (const anchor of anchors) {
        const dx = anchor.x - kk.x;
        const dy = anchor.y - kk.y;
        const length = Math.hypot(dx, dy) || 1;
        const offset = anchor.kind === "window" ? 58 : 34;
        const tx = anchor.x + (dx / length) * offset;
        const ty = anchor.y + (dy / length) * offset;
        if (!pathClear(game.map, s.x, s.y, tx, ty, opts)) continue;
        const safetyGain = dist(tx, ty, kk.x, kk.y) - dist(s.x, s.y, kk.x, kk.y);
        const score = safetyGain * 2 - dist(s.x, s.y, anchor.x, anchor.y);
        if (safetyGain > 4 && score > bestScore) {
          bestScore = score;
          crawlTarget = { x: tx, y: ty };
        }
      }
      if (crawlTarget) {
        navigate(game, s, crawlTarget.x, crawlTarget.y, SURVIVOR_BASE.crawlSpeed * (s.mods?.crawlSpeed || 1), dt, opts);
        return;
      }
    }
    if (time >= (s.pinnedUntil || 0) && killerNear) {
      const dx = s.x - kk.x;
      const dy = s.y - kk.y;
      const l = Math.hypot(dx, dy) || 1;
      game.moveEntity(s, (dx / l) * SURVIVOR_BASE.crawlSpeed * (s.mods?.crawlSpeed || 1), (dy / l) * SURVIVOR_BASE.crawlSpeed * (s.mods?.crawlSpeed || 1), dt);
      s.facing = Math.atan2(dy, dx);
    } else {
      s.vx = 0;
      s.vy = 0;
    }
    return;
  }
  if (s.status === "hooked" || s.status === "carried") return;

  // ---- Inside a locker: wait until safe (but don't hide forever) ----
  if (s.inLockerId) {
    const kk = freshKnown(game, s);
    const threatDist = kk ? dist(s.x, s.y, kk.x, kk.y) : Infinity;
    const hiddenTooLong = time - (ai.hideSince || time) > 12;
    if ((threatDist > p.threatRadius * 1.1 && time > (ai.hideUntil || 0)) || hiddenTooLong) {
      exitLocker(game, s, false);
      ai.hideSince = 0;
      ai.action = "flee";
      ai.fleeUntil = time + 1.8;
      ai.fleePoint = null;
      ai.path = null;
      ai.thinkTimer = 0.12;
    } else if (!ai.hideUntil || threatDist <= p.threatRadius * 1.1) {
      ai.hideUntil = Math.max(ai.hideUntil || 0, time + 1.4);
    }
    return;
  }

  // ---- Trapped / pinned ----
  if (time < (s.pinnedUntil || 0)) {
    s.vx = 0;
    s.vy = 0;
    return;
  }

  switch (ai.action) {
    case "flee":
      executeFlee(game, s, dt, opts);
      break;
    case "repair":
      executeRepair(game, s, dt, opts);
      break;
    case "search_generator": {
      const point=ai.generatorSearchPoint||nextSearchPoint(game,s,ai,"generators",null,opts);
      if(dist(s.x,s.y,point.x,point.y)<30){markSearchPoint(ai,"generators",point);ai.generatorSearchPoint=null;ai.action="idle";s.vx=0;s.vy=0;}
      else navigate(game,s,point.x,point.y,SURVIVOR_BASE.runSpeed,dt,opts);
      break;
    }
    case "search_gate": {
      const side=ai.gateSearchSide||null,point=ai.gateSearchPoint||nextSearchPoint(game,s,ai,"gates",side,opts);
      if(dist(s.x,s.y,point.x,point.y)<30){markSearchPoint(ai,"gates",point,side);ai.gateSearchPoint=null;ai.gateSearchSide=null;ai.action="idle";s.vx=0;s.vy=0;}
      else navigate(game,s,point.x,point.y,SURVIVOR_BASE.runSpeed,dt,opts);
      break;
    }
    case "rescue":
      executeRescue(game, s, dt, opts);
      break;
    case "revive":
      executeRevive(game, s, dt, opts);
      break;
    case "heal":
      executeHeal(game, s, dt, opts);
      break;
    case "escape":
      executeEscape(game, s, dt, opts);
      break;
    case "remove_implant":
      executeRemoveImplant(game, s, dt, opts);
      break;
    case "escape_hatch":
      executeEscapeHatch(game, s, dt, opts);
      break;
    case "search_hatch": {
      const point=ai.hatchSearchPoint||nextSearchPoint(game,s,ai,"hatch",null,opts);
      if(dist(s.x,s.y,point.x,point.y)<30){markSearchPoint(ai,"hatch",point);ai.hatchSearchPoint=null;s.vx=0;s.vy=0;}
      else {ai.hatchSearchPoint=point;navigate(game,s,point.x,point.y,SURVIVOR_BASE.runSpeed,dt,opts);}
      break;
    }
    default:
      s.vx = 0;
      s.vy = 0;
  }
}

function executeEscapeHatch(game,s,dt,opts){
  if(!game.hatch?.open||!s.ai.knownHatch)return;
  if(dist(s.x,s.y,s.ai.knownHatch.x,s.ai.knownHatch.y)<46){s.hatchInteracting=true;s.vx=0;s.vy=0;}
  else navigate(game,s,s.ai.knownHatch.x,s.ai.knownHatch.y,SURVIVOR_BASE.runSpeed,dt,opts);
}

function executeRemoveImplant(game, s, dt, opts) {
  const candidates = game.removalBoxes.filter((b) => !(s.implantSearched || []).includes(b.id));
  const box = candidates.find((b) => b.id === s.ai.target?.id) || candidates.slice().sort((a, b) => dist(s.x, s.y, a.x, a.y) - dist(s.x, s.y, b.x, b.y))[0];
  if (!box) return;
  if (dist(s.x, s.y, box.x, box.y) < 50) {
    s.removingImplant = true;
    s.vx = 0; s.vy = 0;
  } else {
    navigate(game, s, box.x, box.y, SURVIVOR_BASE.runSpeed, dt, opts);
  }
}

function navigate(game, s, tx, ty, speed, dt, opts) {
  const ai = s.ai;
  speed = game.getSurvivorMovementSpeed(s, s.status !== "downed" && speed >= SURVIVOR_BASE.runSpeed - 0.001, speed);
  ai.pathTimer -= dt;
  const targetChanged = !s.pathTarget || dist(s.pathTarget.x, s.pathTarget.y, tx, ty) > 26;
  if (ai.pathTimer <= 0 || targetChanged || !s.path) {
    setPath(s, game.map, tx, ty, opts);
    ai.pathTimer = 0.7 + Math.random() * 0.25;
  }
  const v = followPath(s, speed, dt);
  if (v.stuck) {
    s.vx = 0;
    s.vy = 0;
    s.path = null;
    ai.pathTimer = 0.1;
    return false;
  }
  if (v.arrived) {
    s.vx = 0;
    s.vy = 0;
    if (s.pathFailed) {
      s.path = null;
      ai.pathTimer = 0.15;
      return false;
    }
    return true;
  }
  if (v.dirX !== undefined && (v.x !== 0 || v.y !== 0)) {
    s.facing = Math.atan2(v.dirY, v.dirX);
    const av = avoidTraps(game, s, v.x, v.y);
    game.moveEntity(s, av.x, av.y, dt);
  } else {
    // Never replace a failed route with direct steering through walls.
    s.vx = 0;
    s.vy = 0;
    if (s.pathFailed) { ai.pathTimer = 0.15; s.path = null; }
  }
  return false;
}

function avoidTraps(game, s, vx, vy) {
  if (game.traps.length === 0) return { x: vx, y: vy };
  const sp = Math.hypot(vx, vy) || 1;
  const nx = vx / sp;
  const ny = vy / sp;
  for (const t of game.traps) {
    if (t.triggered || t.armTimer > 0) continue;
    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const d = Math.hypot(dx, dy);
    if (d > 66 || d < 1) continue;
    const dot = (dx * nx + dy * ny) / d;
    if (dot > 0.3) {
      const cross = dx * ny - dy * nx;
      const side = cross > 0 ? -1 : 1;
      return { x: nx * sp * 0.45 - ny * side * sp * 0.95, y: ny * sp * 0.45 + nx * side * sp * 0.95 };
    }
  }
  return { x: vx, y: vy };
}

function executeFlee(game, s, dt, opts) {
  const p = { ...s.archetype };
  if (s.metaBuildType === "chase" || s.metaBuildType === "loop") p.hideBonus = 0;
  const ai = s.ai;
  const time = game.time;
  const kk = freshKnown(game, s);
  const killer = game.killer;
  const evadeSpeed = () => game.getSurvivorMovementSpeed(s, true, SURVIVOR_BASE.runSpeed);

  // Cautious survivors duck into nearby lockers when the killer is closing in
  if (p.hideBonus > 0.4 && kk && !s.inLockerId) {
    const kd = dist(s.x, s.y, kk.x, kk.y);
    if (kd > 300 && !hasLOS(game.map, kk.x, kk.y, s.x, s.y) && time - kk.t < 1.25) {
      const locker = game.lockers.find((l) => !l.occupantId && dist(s.x, s.y, l.x, l.y) < 100 && dist(kk.x, kk.y, l.x, l.y) > 270);
      if (locker) {
        const arrived = navigate(game, s, locker.x, locker.y, evadeSpeed(), dt, opts);
        if (arrived || dist(s.x, s.y, locker.x, locker.y) < 32) {
          enterLocker(game, s, locker);
          ai.hideUntil = time + 3;
          ai.hideSince = time;
          ai.action = "hide";
        }
        return;
      }
    }
  }

  // Optional evaluation-only navigation diagnostics; no gameplay decisions depend on these.
  if (game.config.fullMatchEvaluation && kk) {
    const diag = s.ai.palletDiagnostics ||= { checks: 0, blocked: 0, approaches: 0, abandoned: 0 };
    if (time >= (diag.nextSample || 0)) {
      diag.nextSample = time + 0.5;
      const nearby = game.pallets.filter(p => p.state === "up" && dist(s.x,s.y,p.x,p.y) < 125);
      const reachable = nearby.filter(p => pathClear(game.map,s.x,s.y,p.x,p.y,opts));
      diag.checks += nearby.length; diag.blocked += nearby.length - reachable.length;
      const target = reachable.sort((a,b) => dist(s.x,s.y,a.x,a.y)-dist(s.x,s.y,b.x,b.y))[0];
      if (diag.target && (!target || target.id !== diag.target.id)) {
        if (diag.target.state === "up" && dist(s.x,s.y,diag.target.x,diag.target.y) > 46) diag.abandoned++;
      }
      if (target && target.id !== diag.target?.id) diag.approaches++;
      diag.target = target || null;
    }
  }
  // Use nearby pallets and windows against the killer, including pallet saves while a teammate is carried.
  if (kk) {
    const kd = dist(s.x, s.y, kk.x, kk.y);
    // Short lateral jukes break the killer's direct line and punish predictable lunges.
    if (kd < 76 && time >= (ai.jukeUntil || 0) && !ai.loopAnchor) {
      ai.jukeSide = -(ai.jukeSide || 1);
      ai.jukeUntil = time + 0.85;
      const away = Math.atan2(s.y - kk.y, s.x - kk.x);
      const angle = away + ai.jukeSide * 1.05;
      const jx = s.x + Math.cos(angle) * 78;
      const jy = s.y + Math.sin(angle) * 78;
      if (!game.map.isSolidAt(jx, jy, opts)) {
        ai.fleePoint = { x: jx, y: jy };
        ai.path = null;
        ai.pathTimer = 0;
      }
    }
    // head for a standing pallet when the killer is closing in
    if (kd < 175 && kd > 38) {
      let pal = null;
      let palD = 125;
      for (const pl of game.pallets) {
        if (pl.state !== "up") continue;
        const d = dist(s.x, s.y, pl.x, pl.y);
        if (d < palD && dist(kk.x, kk.y, pl.x, pl.y) > d + 25 && pathClear(game.map, s.x, s.y, pl.x, pl.y, opts)) {
          palD = d;
          pal = pl;
        }
      }
      if (pal) {
        if (palD <= 42) {
          if (canDropPalletForThreat(pal, s, kk) && dist(kk.x, kk.y, pal.x, pal.y) < 155) {
            dropPallet(game, s, pal);
            ai.path = null;
            ai.pathTimer = 0;
            return;
          }
        } else {
          const side = palletSide(pal, s.x, s.y) || 1;
          const x = pal.x + (pal.dir === "v" ? -side * 32 : 0);
          const y = pal.y + (pal.dir === "h" ? -side * 32 : 0);
          if (!game.map.isSolidAt(x, y, opts) && pathClear(game.map, s.x, s.y, x, y, opts)) {
            navigate(game, s, x, y, evadeSpeed(), dt, opts);
            return;
          }
        }
      }
    }
    // drop a standing pallet when the killer is right on top of us
    const palletUp = game.pallets.find(
      (pl) => pl.state === "up" && dist(s.x, s.y, pl.x, pl.y) < 46 &&
        dist(kk.x, kk.y, pl.x, pl.y) < 155 && canDropPalletForThreat(pl, s, kk)
    );
    if (palletUp && kd < 150) {
      dropPallet(game, s, palletUp);
      ai.path = null;
      ai.pathTimer = 0;
      return;
    }
    // vault a downed pallet or window when the killer is on the same side
    const palletDown = game.pallets.find((pl) => {
      if (pl.state !== "down" || time < pl.cooldownUntil) return false;
      if (dist(s.x, s.y, pl.x, pl.y) > 50) return false;
      const sameSide = pl.dir === "h"
        ? (s.y - pl.y) * (kk.y - pl.y) > 0
        : (s.x - pl.x) * (kk.x - pl.x) > 0;
      return sameSide && kd < 120;
    });
    if (palletDown && kd < 110) {
      if (startVault(game, s, "pallet", palletDown)) return;
    }
    const win = game.windows.find((w) => {
      if (dist(s.x, s.y, w.x, w.y) > 48) return false;
      const sameSide = w.axis === "v"
        ? (s.y - w.y) * (kk.y - w.y) > 0
        : (s.x - w.x) * (kk.x - w.x) > 0;
      return sameSide && kd < 150;
    });
    if (win && kd < 130 && time >= (ai.nextChaseVaultAt || 0)) {
      if (startVault(game, s, "window", win)) { ai.nextChaseVaultAt = time + 2; return; }
    }
    // Approach the near-side floor, not the solid window tile.
    if (kd < 235 && kd > 55) {
      let best = null;
      for (const w of game.windows) {
        const side = Math.sign(w.axis === "v" ? s.y - w.y : s.x - w.x) || 1;
        const x = w.x + (w.axis === "v" ? 0 : side * 34);
        const y = w.y + (w.axis === "v" ? side * 34 : 0);
        const d = dist(s.x, s.y, x, y);
        const farX = 2 * w.x - x, farY = 2 * w.y - y;
        if (time < (ai.nextChaseVaultAt || 0) || game.map.isSolidAt(farX, farY, opts) || dist(kk.x, kk.y, farX, farY) < dist(kk.x, kk.y, x, y) + 15) continue;
        if (d < 30 || d > 160 || dist(kk.x, kk.y, x, y) < d + 35 || !pathClear(game.map, s.x, s.y, x, y, opts)) continue;
        if (!best || d < best.d) best = { x, y, d };
      }
      if (best) { navigate(game, s, best.x, best.y, evadeSpeed(), dt, opts); return; }
    }
  }

  // Loop around nearby pallets/windows instead of choosing one straight escape line.
  if (kk) {
    const kd = dist(s.x, s.y, kk.x, kk.y);
    const anchors = [
      ...(killer.carryingId ? [] : game.pallets.filter((pl) => pl.state !== "broken").map((pl) => ({ x: pl.x, y: pl.y, kind: "pallet" }))),
      ...game.windows.map((w) => ({ x: w.x, y: w.y, kind: "window" })),
    ].filter((a) => dist(s.x, s.y, a.x, a.y) < 220 && pathClear(game.map, s.x, s.y, a.x, a.y, opts));
    anchors.sort((a, b) => {
      const score = (anchor) => dist(anchor.x, anchor.y, kk.x, kk.y) - dist(s.x, s.y, anchor.x, anchor.y) * 0.65 + (anchor.kind === "window" ? 12 : 0);
      return score(b) - score(a);
    });
    const anchor = anchors[0];
    if (anchor && kd < 235) {
      if (!ai.loopAnchor || dist(ai.loopAnchor.x, ai.loopAnchor.y, anchor.x, anchor.y) > 24 || time >= (ai.loopUntil || 0)) {
        ai.loopSide = -(ai.loopSide || 1);
        ai.loopAnchor = { x: anchor.x, y: anchor.y };
        ai.loopUntil = time + 1.15;
        const base = Math.atan2(s.y - anchor.y, s.x - anchor.x);
        const angle = base + ai.loopSide * 1.15;
        const point = { x: anchor.x + Math.cos(angle) * 72, y: anchor.y + Math.sin(angle) * 72 };
        if (!game.map.isSolidAt(point.x, point.y, opts) && pathClear(game.map, s.x, s.y, point.x, point.y, opts)) {
          ai.fleePoint = point;
          ai.path = null;
          ai.pathTimer = 0;
        }
      }
      if (ai.fleePoint && time < (ai.loopUntil || 0)) {
        navigate(game, s, ai.fleePoint.x, ai.fleePoint.y, evadeSpeed(), dt, opts);
        return;
      }
    }
  }

  // choose / refresh a flee destination away from the killer
  const fleePoint = ai.fleePoint;
  if (!fleePoint || dist(s.x, s.y, fleePoint.x, fleePoint.y) < 30 || !s.path || s.path.length === 0) {
    ai.fleePoint = computeFleePoint(game, s, kk);
    ai.path = null;
    ai.pathTimer = 0;
  }
  const target = ai.fleePoint;
  const runSpeed = evadeSpeed();
  navigate(game, s, target.x, target.y, runSpeed, dt, opts);
}

function computeFleePoint(game, s, kk) {
  const map = game.map;
  let best = null;
  let bestScore = -Infinity;
  const dirs = 10;
  const baseAngle = kk ? Math.atan2(s.y - kk.y, s.x - kk.x) : Math.random() * Math.PI * 2;
  for (let i = 0; i < dirs; i++) {
    const off = (i / (dirs - 1) - 0.5) * Math.PI * 1.5;
    const ang = baseAngle + off;
    for (const distMul of [5, 8]) {
      const tx = Math.round((s.x + Math.cos(ang) * 32 * distMul) / 32);
      const ty = Math.round((s.y + Math.sin(ang) * 32 * distMul) / 32);
      if (tx < 1 || ty < 1 || tx >= map.width - 1 || ty >= map.height - 1) continue;
      if (map.isBlockedTile(tx, ty, game.getPathOpts())) continue;
      const wx = tx * 32 + 16;
      const wy = ty * 32 + 16;
      let score = kk ? dist(wx, wy, kk.x, kk.y) : 0;
      // Prefer hard cover and a clear route, not only the farthest straight-line point.
      if (kk && !hasLOS(map, kk.x, kk.y, wx, wy)) score += 120;
      if (pathClear(map, s.x, s.y, wx, wy, game.getPathOpts())) score += 60;
      if (score > bestScore) {
        bestScore = score;
        best = { x: wx, y: wy };
      }
    }
  }
  if (!best) {
    const ang = Math.random() * Math.PI * 2;
    best = { x: s.x + Math.cos(ang) * 100, y: s.y + Math.sin(ang) * 100 };
  }
  return best;
}

function executeRepair(game, s, dt, opts) {
  const ai = s.ai;
  const gen = game.generators.find((g) => g.id === ai.repairGenId && !g.repaired);
  if (!gen) {
    ai.thinkTimer = 0;
    return;
  }
  const d = dist(s.x, s.y, gen.x, gen.y);
  if (d > 42) {
    const speed = d > 170 ? SURVIVOR_BASE.runSpeed : SURVIVOR_BASE.walkSpeed;
    navigate(game, s, gen.x, gen.y, speed, dt, opts);
  } else {
    s.vx = 0;
    s.vy = 0;
    s.facing = Math.atan2(gen.y - s.y, gen.x - s.x);
    s.repairTargetId = gen.id;
  }
}

function executeRescue(game, s, dt, opts) {
  const ai = s.ai;
  const target = game.survivors.find((o) => o.id === ai.targetId && o.status === "hooked");
  if (!target) {
    ai.action = "idle";
    return;
  }
  const hook = game.hooks.find((h) => h.id === target.hookId) || target;
  const d = dist(s.x, s.y, hook.x, hook.y);
  if (d > 38) {
    const speed = d > 150 ? SURVIVOR_BASE.runSpeed : SURVIVOR_BASE.walkSpeed;
    navigate(game, s, hook.x, hook.y, speed, dt, opts);
  } else {
    s.vx = 0;
    s.vy = 0;
    s.rescueTargetId = target.id;
  }
}

function executeRevive(game, s, dt, opts) {
  const ai = s.ai;
  const target = game.survivors.find((o) => o.id === ai.targetId && o.status === "downed");
  if (!target) {
    ai.action = "idle";
    return;
  }
  const d = dist(s.x, s.y, target.x, target.y);
  if (d > 34) {
    const speed = d > 150 ? SURVIVOR_BASE.runSpeed : SURVIVOR_BASE.walkSpeed;
    navigate(game, s, target.x, target.y, speed, dt, opts);
  } else {
    s.vx = 0;
    s.vy = 0;
    s.reviveTargetId = target.id;
  }
}

function executeHeal(game, s, dt, opts) {
  const ai = s.ai;
  if (ai.targetId === s.id) {
    if (!game.canSelfHeal(s)) {
      ai.action = "idle";
      s.selfHealing = false;
      return;
    }
    s.vx = 0;
    s.vy = 0;
    s.selfHealing = true;
    return;
  }
  const target = game.survivors.find((o) => o.id === ai.targetId && o.status === "injured");
  if (!target) {
    ai.action = "idle";
    return;
  }
  const d = dist(s.x, s.y, target.x, target.y);
  if (d > 34) {
    navigate(game, s, target.x, target.y, SURVIVOR_BASE.walkSpeed, dt, opts);
  } else {
    s.vx = 0;
    s.vy = 0;
    s.healingTargetId = target.id;
  }
}

function executeEscape(game,s,dt,opts){
  const ai=s.ai,gate=game.gates.find(g=>g.id===ai.targetId&&ai.knownGateIds?.includes(g.id));
  if(!gate)return;
  if(gate.open){
    const point={x:gate.side==="left"?33:game.worldW-33,y:gate.y};
    if(dist(s.x,s.y,point.x,point.y)>4)navigate(game,s,point.x,point.y,SURVIVOR_BASE.runSpeed,dt,opts);
    return;
  }
  const point=gate.side==="left"?{x:52,y:gate.y}:{x:game.worldW-52,y:gate.y};
  const d=dist(s.x,s.y,point.x,point.y);
  if(d>26)navigate(game,s,point.x,point.y,d>160?SURVIVOR_BASE.runSpeed:SURVIVOR_BASE.walkSpeed,dt,opts);
  else{s.vx=0;s.vy=0;s.facing=gate.side==="left"?Math.PI:0;s.openingGateId=gate.id;}
}
