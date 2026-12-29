// AI killer state machines for The Stalker and The Trapper
import { KILLERS, MAP_DEF, TILE, WORLD_W } from "../config";
import { findPath, followPath, setPath, hasLOS, pathClear, tileCenter, randomFloorNear } from "../navigation";
import { nextSearchPoint, markSearchPoint } from "./objectiveSearch";
import { createMemorySystem, rememberEntity, recallEntity, scoreKillerTarget } from "./yukaTactics";
import { predictPPOAction } from "./ppoPolicy";
import {
  dist,
  killerSight,
  startVault,
  breakPalletInstant,
} from "../interactions";

export function initKillerAI(game, k) {
  k.ai.knownGeneratorIds = game.generators.map((gen) => gen.id);
  k.ai.generatorIntel = {};
  if (k.type === "trapper") {
    k.ai.trapSpots = buildTrapSpots(game);
    for (const gen of game.generators) addKnownGeneratorTrapSpots(game, k, gen);
  } else {
    k.ai.trapSpots = [];
  }
  k.ai.survivorMemory = createMemorySystem(8);
  k.ai.noiseSeenT = game.time;
  k.ai.lastTrapAlertT = 0;
}

function buildTrapSpots(game) {
  const map = game.map;
  const opts = { extraBlocked: new Set() };
  const spots = [];
  const add = (x, y, priority) => {
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    if (tx < 1 || ty < 1 || tx >= map.width - 1 || ty >= map.height - 1) return;
    if (map.isBlockedTile(tx, ty, opts)) return;
    if (spots.some((s) => dist(s.x, s.y, x, y) < 26)) return;
    spots.push({ x, y, priority, placed: false });
  };
  // pallets: both sides
  for (const p of game.pallets) {
    if (p.dir === "h") {
      add(p.x, p.y - 52, 1);
      add(p.x, p.y + 52, 1);
    } else {
      add(p.x - 52, p.y, 1);
      add(p.x + 52, p.y, 1);
    }
  }
  // windows: both sides
  for (const w of game.windows) {
    add(w.x - 54, w.y, 1);
    add(w.x + 54, w.y, 1);
  }
  // corridor routes
  for (const [tx, ty] of [
    [20, 7],
    [20, 20],
    [13, 14],
    [26, 14],
    [6, 14],
    [33, 14],
  ]) {
    const c = tileCenter(tx, ty);
    add(c.x, c.y, 2);
  }
  spots.sort((a, b) => a.priority - b.priority);
  return spots;
}

function addKnownGeneratorTrapSpots(game,k,gen){
  if(k.type!=="trapper")return;
  const spots=k.ai.trapSpots||(k.ai.trapSpots=[]),opts={extraBlocked:new Set()};
  for(const [ox,oy] of [[0,-54],[0,54],[-54,0],[54,0]]){
    const x=gen.x+ox,y=gen.y+oy,tx=Math.floor(x/TILE),ty=Math.floor(y/TILE);
    if(tx<1||ty<1||tx>=game.map.width-1||ty>=game.map.height-1||game.map.isBlockedTile(tx,ty,opts))continue;
    if(spots.some(sp=>dist(sp.x,sp.y,x,y)<26))continue;
    spots.push({x,y,priority:0,placed:false,generatorId:gen.id});
  }
  spots.sort((a,b)=>a.priority-b.priority);
}

export function updateKillerAI(game, k, dt) {
  if (!k || (k.isPlayer && !game.config.simulationAI) || k.status === "dormant") return;
  const ai = k.ai;
  const def = game.killerDef;

  if (k.status === "stunned" || k.status === "vaulting") return;
  if (k.action) return; // action (break/pickup/hook/kick/trap) is resolved by Game
  if (k.abilityState) return; // lunge is driven by Game
  if (game.tryAIPickup(k)) return;
  if (k.carryingId) ai.state = "carry";
  if (k.type === "infector" && game.time >= (k.corruptPurgeUntil || 0)) {
    const pool = game.removalBoxes.find(box => box.corrupted && dist(k.x,k.y,box.x,box.y) < 52 &&
      hasLOS(game.map,k.x,k.y,box.x,box.y));
    if (pool && game.consumeCorruptedStation(k,pool)) return;
  }

  if(ai.state==="chase"){ai.chaseTime=(ai.chaseTime||0)+dt;if(ai.chaseTime>=60)ai.bloodlust=Math.min(3,1+Math.floor((ai.chaseTime-60)/30));}
  else {ai.chaseTime=0;ai.bloodlust=0;ai.bloodlustTargetId=null;}

  ai.knownGeneratorIds = game.generators.map((gen) => gen.id);
  ai.knownGateIds=ai.knownGateIds||[];
  ai.generatorIntel=ai.generatorIntel||{};
  const hearRange = def.soundRange * ((k.mods && k.mods.clueRange) || 1);
  for (const gen of game.generators) {
    const d = dist(k.x, k.y, gen.x, gen.y);
    const visible = d <= def.visionRange && hasLOS(game.map, k.x, k.y, gen.x, gen.y);
    const intel = ai.generatorIntel[gen.id] || (ai.generatorIntel[gen.id] = { progress: null, workingUntil: 0, lastSeenAt: 0, lastHeardAt: 0 });
    if (visible) {
      intel.progress = gen.progress || 0;
      intel.lastSeenAt = game.time;
      if (gen.repairingIds?.length) intel.workingUntil = Math.max(intel.workingUntil, game.time + 2.8);
    }
    if (d <= hearRange) {
      const repairNoise = (game.noiseEvents || []).slice().reverse().find((n) => n.type === "repair" && n.genId === gen.id && game.time - n.t <= 2.8);
      if (repairNoise) {
        intel.workingUntil = Math.max(intel.workingUntil, repairNoise.t + 3.2);
        intel.lastHeardAt = repairNoise.t;
      }
    }
  }
  for(const gate of game.gates)if(dist(k.x,k.y,gate.x,gate.y)<280&&hasLOS(game.map,k.x,k.y,gate.x,gate.y)&&!ai.knownGateIds.includes(gate.id))ai.knownGateIds.push(gate.id);
  if(game.hatch?.open&&dist(k.x,k.y,game.hatch.x,game.hatch.y)<240&&hasLOS(game.map,k.x,k.y,game.hatch.x,game.hatch.y)){ai.knownHatch={x:game.hatch.x,y:game.hatch.y,t:game.time};ai.hatchSearchPoint=null;}
  // ---- perception ----
  let seen = null;
  let bestD = Infinity;
  for (const s of game.survivors) {
    if (s.status === "sacrificed" || s.status === "escaped" || s.status === "carried" || s.status === "hooked") continue;
    if (s.inLockerId) continue;
    if (killerSight(game, k, s)) {
      rememberEntity(ai, "survivorMemory", s, s.x, s.y, game.time);
      const d = dist(k.x, k.y, s.x, s.y);
      // Avoid repeatedly reacquiring a survivor who was just unhooked when another target is available.
      // Favor a vulnerable injured target when distances are comparable,
      // while avoiding recently-unhooked protection.
      const recentlyProtected = game.time < (s.recentlyUnhookedUntil || 0);
      const desirability = scoreKillerTarget(d, s.status, recentlyProtected);
      const priorityDistance = d - desirability * 1.25 + (recentlyProtected ? 190 : 0);
      if (priorityDistance < bestD) {
        bestD = priorityDistance;
        seen = s;
      }
    }
  }
  if (seen) {
    if(ai.state!=="chase"||ai.targetId!==seen.id){ai.chaseTime=0;ai.bloodlust=0;ai.bloodlustTargetId=seen.id;}
    ai.lastKnown = { x: seen.x, y: seen.y, t: game.time };
    ai.lastSeenAt = game.time;
    ai.seenTargetId = seen.id;
  }
  // remember survivors slipping into lockers in view
  for (const l of game.lockers) {
    if (!l.occupantId) continue;
    const d = dist(k.x, k.y, l.x, l.y);
    if (d > def.visionRange) continue;
    if (!hasLOS(game.map, k.x, k.y, l.x, l.y)) continue;
    let diff = Math.atan2(l.y - k.y, l.x - k.x) - k.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < def.visionHalfAngle || d < 165) {
      ai.sawLockerId = l.id;
      ai.sawLockerTimer = game.time + 7;
    }
  }

  ai.thinkTimer -= dt;
  if (ai.thinkTimer <= 0) {
    ai.thinkTimer = 0.14 + Math.random() * 0.05;
    think(game, k, seen);
  }
  applyRLTrainingChoice(game, k);
  act(game, k, dt, seen);
}

function applyRLTrainingChoice(game, k) {
  const livePPO = game.config.ppoOpponent === true && game.mode === "survivor";
  if (!game.config.rlTraining && !livePPO) return;
  const ai = k.ai;
  // Never let training interrupt a chase, pickup, carry, or active search.
  if (["chase", "pickup", "carry", "search", "investigate"].includes(ai.state)) {
    ai.rlTrainingTarget = null;
    return;
  }
  if (livePPO && game.time >= (game.ppoNextActionAt || 0)) {
    game.rlTrainingAction = predictPPOAction(game, k);
    game.ppoNextActionAt = game.time + 3;
  }
  const action = Math.max(0, Math.min(7, Math.floor(Number(game.rlTrainingAction) || 0)));
  if (action === 0) {
    ai.rlTrainingTarget = null;
    if (ai.state === "rl_patrol") ai.state = "patrol";
    return;
  }
  const gen = (game.rlGeneratorOrder || game.generators)[action - 1];
  if (!gen || gen.repaired) {
    ai.rlTrainingTarget = null;
    if (ai.state === "rl_patrol") ai.state = "patrol";
    return;
  }
  ai.rlTrainingTarget = { id: gen.id };
  ai.state = "rl_patrol";
}

function think(game, k, seen) {
  const ai = k.ai;
  const def = game.killerDef;
  const time = game.time;

  // ---- Trapper: triggered traps take priority ----
  if (game.trapAlert && game.trapAlert.t > (ai.lastTrapAlertT || 0)) {
    ai.lastTrapAlertT = game.trapAlert.t;
    const sv = game.survivors.find((s) => s.id === game.trapAlert.survivorId);
    if (sv && sv.status !== "sacrificed" && sv.status !== "escaped" && sv.status !== "carried" && sv.status !== "hooked") {
      ai.targetId = sv.id;
      ai.lastKnown = { x: sv.x, y: sv.y, t: time };
      ai.lastSeenAt = time;
      ai.state = "chase";
      ai.chaseTime = 0;
      ai.stateTimer = 0;
      return;
    }
  }

  // A recent unhook is a high-value event: investigate the hook area when not chasing.
  if (ai.lastUnhooked && time - ai.lastUnhooked.t < 12 && !seen && ai.state !== "chase" && ai.state !== "carry" && ai.state !== "pickup") {
    ai.investigatePos = { x: ai.lastUnhooked.x, y: ai.lastUnhooked.y };
    ai.investigateUntil = Math.max(ai.investigateUntil || 0, ai.lastUnhooked.t + 8);
    ai.state = "investigate";
    ai.path = null;
    ai.pathTimer = 0;
  }

  // ---- Noise clues (sound range limited) ----
  const hearRange = def.soundRange * ((k.mods && k.mods.clueRange) || 1);
  let newestNoise = null;
  for (let i = game.noiseEvents.length - 1; i >= 0; i--) {
    const n = game.noiseEvents[i];
    if (n.t <= (ai.noiseSeenT || 0)) break;
    if (dist(k.x, k.y, n.x, n.y) <= hearRange * (n.strength || 1)) {
      newestNoise = n;
      break;
    }
  }
  ai.noiseSeenT = time;
  const newestTrail = [...(game.trails || [])].reverse().find((trail) =>
    trail.t > (ai.lastTrailSeenT || 0) &&
    dist(k.x, k.y, trail.x, trail.y) <= hearRange &&
    hasLOS(game.map, k.x, k.y, trail.x, trail.y)
  );
  if (newestTrail) {
    ai.lastTrailSeenT = newestTrail.t;
    if (ai.state !== "chase" && ai.state !== "carry" && ai.state !== "pickup") {
      ai.investigatePos = { x: newestTrail.x, y: newestTrail.y };
      ai.investigateUntil = time + 5;
      ai.state = "investigate";
      ai.path = null;
      ai.pathTimer = 0;
    }
  }
  const alert=(game.alerts||[]).filter(a=>a.t>(ai.lastAlertT||0)).sort((a,b)=>b.t-a.t)[0];
  if(alert&&ai.state!=="chase"&&ai.state!=="carry"&&ai.state!=="pickup"){ai.lastAlertT=alert.t;ai.investigatePos={x:alert.x,y:alert.y};ai.investigateUntil=time+6;ai.state="investigate";ai.path=null;ai.pathTimer=0;}
  if (newestNoise && ai.state !== "chase" && ai.state !== "carry" && ai.state !== "pickup") {
    ai.investigatePos = { x: newestNoise.x, y: newestNoise.y };
    ai.investigateUntil = time + (k.type === "stalker" ? 8 : 6);
    ai.state = "investigate";
    ai.path = null;
    ai.pathTimer = 0;
  }

  // ---- Carry state ----
  if (k.carryingId) {
    ai.state = "carry";
    return;
  }

  // ---- Validate chase target ----
  let target = ai.targetId ? game.survivors.find((s) => s.id === ai.targetId) : null;
  if (target && (target.status === "sacrificed" || target.status === "escaped" || target.status === "hooked" || target.status === "carried")) {
    target = null;
    ai.targetId = null;
    if (ai.state === "chase" || ai.state === "pickup") ai.state = "patrol";
  }

  // ---- Pick up a downed target ----
  if (ai.state === "chase" && target && target.status === "downed") {
    ai.state = "pickup";
  }

  // ---- Acquire a new chase ----
  if (ai.state !== "chase" && ai.state !== "pickup" && ai.state !== "carry" && seen) {
    ai.state = "chase";
    ai.targetId = seen.id;
    ai.chaseTime = 0;
    ai.lastSeenAt = time;
    ai.targetSeenAt = time;
    ai.targetLastLOSTAt = time;
    ai.lastKnown = { x: seen.x, y: seen.y, t: time };
    ai.lockerSearchId = null;
    return;
  }

  if (ai.state === "chase" && target) {
    // If a recently rescued target is still protected, switch to another visible survivor.
    if (time < (target.recentlyUnhookedUntil || 0) && seen && seen.id !== target.id && time >= (seen.recentlyUnhookedUntil || 0)) {
      ai.targetId = seen.id;
      ai.chaseTime = 0; ai.bloodlust = 0; ai.bloodlustTargetId = seen.id;
      ai.lastSeenAt = time;
      ai.targetSeenAt = time;
      ai.targetLastLOSTAt = time;
      ai.lastKnown = { x: seen.x, y: seen.y, t: time };
      return;
    }
    // Locker entry spotted → search the locker
    if (target.inLockerId && ai.sawLockerId) {
      const l = game.lockers.find((lk) => lk.id === ai.sawLockerId);
      if (l && l.occupantId === target.id && time - (target.inLockerSince || time) >= 5) {
        ai.state = "search";
        ai.lastKnown = { x: l.x, y: l.y, t: time };
        ai.lockerSearchId = l.id;
        ai.searchTimer = def.ai.searchTime + 2;
        return;
      }
    }
    const visible = seen && seen.id === target.id;
    if (!visible) {
      const remembered = recallEntity(ai.survivorMemory, target, time);
      if (remembered && remembered.t >= (ai.lastKnown?.t ?? -Infinity)) ai.lastKnown = remembered;
    }
    const hasTargetLOS = hasLOS(game.map, k.x, k.y, target.x, target.y);
    if (hasTargetLOS) ai.targetLastLOSTAt = time;
    if (seen && seen.id !== target.id) {
      const alternateScore = dist(k.x, k.y, seen.x, seen.y) - (seen.status === "downed" ? 90 : seen.status === "injured" ? 28 : 0);
      const currentScore = dist(k.x, k.y, target.x, target.y) - (target.status === "downed" ? 90 : target.status === "injured" ? 28 : 0);
      if (alternateScore + 72 < currentScore && time >= (seen.recentlyUnhookedUntil || 0)) {
        ai.targetId = seen.id;ai.chaseTime=0;ai.bloodlust=0;ai.bloodlustTargetId=seen.id;
        ai.lastKnown = { x: seen.x, y: seen.y, t: time };
        ai.lastSeenAt = time;
        ai.targetLastLOSTAt = time;
        return;
      }
    }
    if (visible) {
      ai.lastSeenAt = time;
      ai.targetSeenAt = time;
      ai.lastKnown = { x: target.x, y: target.y, t: time };
    }
    // Public DBD chase-end rules: break pursuit beyond 18m or after 8s
    // without line of sight. A chase is not abandoned just because no hit landed.
    const baseChaseDistance = 18 * 28;
    const stateDistance = target.status === "downed" ? Infinity : target.status === "injured" ? baseChaseDistance * 1.35 : baseChaseDistance;
    const recentHit = ai.lastHitTargetId === target.id && time - (ai.lastHitAt || -Infinity) < 4.5;
    const lostLOSFor = time - (ai.targetLastLOSTAt ?? ai.targetSeenAt ?? time);
    const targetDistance = dist(k.x, k.y, target.x, target.y);
    if ((!recentHit && targetDistance > stateDistance) || (!recentHit && target.status !== "downed" && !hasTargetLOS && lostLOSFor >= 8)) {
      if (target.id === game.obsessionId && k.mods?.playWithFood) k.playWithFoodTokens = Math.min(3, (k.playWithFoodTokens || 0) + 1);
      ai.state = "search";
      ai.searchTimer = Math.max(def.ai.searchTime, 5);
      ai.lastKnown = { x: target.x, y: target.y, t: time };
      ai.targetId = null;
      ai.lockerSearchId = null;
      ai.chaseTime = 0;
      ai.targetLastLOSTAt = 0;
      return;
    }
    if (target.status === "downed") {
      ai.state = "pickup";
    }
    return;
  }

  // ---- Search a locker we saw someone enter ----
  if (ai.sawLockerId && time < (ai.sawLockerTimer || 0)) {
    const l = game.lockers.find((lk) => lk.id === ai.sawLockerId);
    if (l && l.occupantId) {
      ai.state = "search";
      ai.lastKnown = { x: l.x, y: l.y, t: time };
      ai.lockerSearchId = l.id;
      ai.searchTimer = def.ai.searchTime + 2;
      return;
    }
    ai.sawLockerId = null;
  }

  // ---- Pickup state without a target ----
  if (ai.state === "pickup") {
    if (!target || target.status !== "downed") {
      ai.state = "patrol";
      ai.targetId = null;
    }
    return;
  }

  // ---- Search: go to last known position ----
  if (ai.state === "search") {
    if (!ai.lastKnown && !ai.lockerSearchId) {
      ai.state = "patrol";
    }
    return;
  }

  // ---- Investigate: go check a noise ----
  if (ai.state === "investigate") {
    if (!ai.investigatePos || time > ai.investigateUntil) {
      ai.state = "patrol";
    }
    return;
  }

  if(time<45){ai.state="wander";if(!ai.wanderPos||time>=(ai.wanderRefreshAt||0)||dist(k.x,k.y,ai.wanderPos.x,ai.wanderPos.y)<34){ai.wanderPos=randomFloorNear(game.map,k.x/TILE,k.y/TILE,9,game.getPathOpts());ai.wanderRefreshAt=time+3.5+Math.random()*2.5;ai.path=null;ai.pathTimer=0;}return;}
  if(ai.state==="wander"){ai.state="patrol";ai.wanderPos=null;}
  // ---- Patrol ----
  ai.state = "patrol";
}

function act(game, k, dt, seen) {
  const ai = k.ai;
  const def = game.killerDef;
  const time = game.time;
  const mods = k.mods || game.emptyMods;
  const speed = k.speed; // Chase modifier is already included in Game.

  if ((game.config.rlTraining || game.config.ppoOpponent) && ai.state === "rl_patrol" && ai.rlTrainingTarget) {
    const gen = game.generators.find((item) => item.id === ai.rlTrainingTarget.id);
    if (!gen || gen.repaired) {
      ai.rlTrainingTarget = null;
      ai.state = "patrol";
      return;
    }
    if (dist(k.x, k.y, gen.x, gen.y) < 40) {
      k.vx = 0;
      k.vy = 0;
    } else {
      moveToward(game, k, gen.x, gen.y, speed, dt, false);
    }
    return;
  }

  if(ai.state==="wander"){const p=ai.wanderPos||randomFloorNear(game.map,k.x/TILE,k.y/TILE,8,game.getPathOpts());if(dist(k.x,k.y,p.x,p.y)<34){k.vx=0;k.vy=0;if(time>=(ai.wanderRefreshAt||0)){ai.wanderPos=randomFloorNear(game.map,k.x/TILE,k.y/TILE,9,game.getPathOpts());ai.wanderRefreshAt=time+3.5+Math.random()*2.5;ai.path=null;ai.pathTimer=0;}}else moveToward(game,k,p.x,p.y,speed,dt,false);return;}
  if (ai.state === "chase" || ai.state === "pickup") {
    const target = game.survivors.find((s) => s.id === ai.targetId);
    if (!target) {
      ai.state = "patrol";
      return;
    }
    if (target.status === "downed" || (target.status === "injured" && game.time < (target.pinnedUntil || 0))) {
      if (game.tryAIPickup(k,target)) return;
      if (checkPalletBlock(game, k, target)) return;
      if (checkWindowVault(game, k, target, dt)) return;
      const d=dist(k.x,k.y,target.x,target.y);
      const lead=Math.min(.25,d/Math.max(1,speed)*.4);
      const px=target.x+(target.vx||0)*lead,py=target.y+(target.vy||0)*lead;
      const opts=game.getPathOpts();
      // A short intercept rather than repeatedly following the previous crawl position.
      const canLead=pathClear(game.map,k.x,k.y,px,py,opts);
      moveToward(game,k,canLead?px:target.x,canLead?py:target.y,speed,dt,true);
      game.tryAIPickup(k,target); // check again immediately after crossing into pickup range
      return;
    }
    if (target.inLockerId) {
      const locker = game.lockers.find((l) => l.id === target.inLockerId);
      const hiddenFor = time - (target.inLockerSince || time);
      if (hiddenFor < 5) {
        if (locker) moveToward(game, k, locker.x, locker.y, speed, dt, false);
        return;
      }
      ai.state = "search";
      ai.searchTimer = def.ai.searchTime + 2;
      ai.lockerSearchId = locker?.id || ai.sawLockerId;
      return;
    }
    if (target.status !== "healthy" && target.status !== "injured") {
      ai.state = "search";
      ai.searchTimer = def.ai.searchTime;
      return;
    }
    const visible = seen && seen.id === target.id;
    const d = dist(k.x, k.y, target.x, target.y);

    // Strike when in range
    if (visible && d < def.attackRange + 8 && k.attack.phase === "ready" && k.attack.cooldown <= 0) {
      k.facing = Math.atan2(target.y - k.y, target.x - k.x);
      game.startKillerAttack(k);
      return;
    }

    // Abilities in chase
    if (k.type === "stalker" && game.rushCharges(k) > 0 && k.attack.phase === "ready" && visible && d > Math.max(68, def.attackRange + 10)) {
      const travel = k.speed * def.ability.speedMult * (mods.abilitySpeedMult || 1) * def.ability.duration * (mods.abilityDurationMult || 1);
      const reach = travel + (def.ability.hitRange + 8) * (mods.abilityRangeMult || 1) + target.radius;
      const lead = def.ability.windup + def.ability.duration * 0.5;
      const aimX = target.x + (target.vx || 0) * lead;
      const aimY = target.y + (target.vy || 0) * lead;
      if (dist(k.x,k.y,aimX,aimY) <= reach && pathClear(game.map,k.x,k.y,aimX,aimY,game.getPathOpts())) {
        k.facing = Math.atan2(aimY-k.y,aimX-k.x);
        if (game.startLunge(k, { targetId: target.id })) return;
      } else if (game.rushCharges(k) > 1 && d > reach && d < reach + travel && pathClear(game.map,k.x,k.y,target.x,target.y,game.getPathOpts())) {
        k.facing = Math.atan2(target.y-k.y,target.x-k.x);
        if (game.startLunge(k, { mobilityOnly: true, targetId: target.id })) return;
      }
    }
    if (k.type === "infector" && k.abilityCooldown <= 0 && visible && d > 76 &&
        d < ((def.ability.streamRange || 190) * (k.mods?.sporeRangeMult || 1) + 24) &&
        (time < (k.corruptPurgeUntil || 0) || (!target.hasImplant && (target.infection || 0) < 100)) &&
        hasLOS(game.map, k.x, k.y, target.x, target.y)) {
      // Predict a short time ahead, but never fire beyond the actual stream range.
      const lead = Math.min(0.42, d / Math.max(1, k.speed) * 0.45);
      const aimX = target.x + (target.vx || 0) * lead;
      const aimY = target.y + (target.vy || 0) * lead;
      // Keep pursuing during the burst using the same movement slowdown as the player.
      moveToward(game, k, target.x, target.y, k.speed, dt, true);
      k.facing = Math.atan2(aimY - k.y, aimX - k.x);
      game.shootSpores(k);
      return;
    }
    if (k.type === "trapper" && k.trapsLeft > 0 && k.abilityCooldown <= 0 &&
        d > 105 && d < 250 && time > (ai.trapChaseAt || 0)) {
      // Place at a prepared choke point near the Survivor's likely route, not randomly.
      const spot = (ai.trapSpots || []).filter((sp) => !sp.placed &&
        dist(k.x, k.y, sp.x, sp.y) < 30 && dist(target.x, target.y, sp.x, sp.y) < 138 &&
        pathClear(game.map, k.x, k.y, sp.x, sp.y, game.getPathOpts()))
        .sort((a, b) => dist(k.x, k.y, a.x, a.y) - dist(k.x, k.y, b.x, b.y))[0];
      if (spot) {
        if (game.startKillerAction(k, "place_trap", {})) { ai.trapChaseAt = time + 5.5; return; }
      }
    }

    // Obstacles: break a dropped pallet between us and the target, vault a window
    if (checkPalletBlock(game, k, target)) return;
    if (checkWindowVault(game, k, target, dt)) return;

    // Movement with route prediction when the target is visible
    if (visible && hasDirectRoute(game, k, target.x, target.y, dt)) {
      const px = target.x + (target.vx || 0) * 0.26;
      const py = target.y + (target.vy || 0) * 0.26;
      const ang = Math.atan2(py - k.y, px - k.x);
      k.facing = ang;
      game.moveEntity(k, Math.cos(ang) * speed, Math.sin(ang) * speed, dt);
    } else {
      moveToward(game, k, target.x, target.y, speed, dt, false);
    }
    return;
  }

  if (ai.state === "carry") {
    const s = game.survivors.find((sv) => sv.id === k.carryingId);
    if (!s) {
      ai.state = "patrol";
      return;
    }
    const hook = findBestHook(game, k);
    if (!hook) {
      ai.state = "patrol";
      return;
    }
    const d = dist(k.x, k.y, hook.x, hook.y);
    if (d < 42) {
      game.startKillerAction(k, "hook", { hookId: hook.id, survivorId: s.id });
      return;
    }
    if (checkPalletBlock(game, k, hook)) return;
    moveToward(game, k, hook.x, hook.y, speed * def.carryingSpeedMult * (mods.carrySpeedMult || 1), dt, false);
    return;
  }

  if (ai.state === "search") {
    ai.searchTimer -= dt;
    const locker = ai.lockerSearchId ? game.lockers.find((l) => l.id === ai.lockerSearchId) : null;
    const tgt = locker || ai.lastKnown;
    if (tgt) {
      const d = dist(k.x, k.y, tgt.x, tgt.y);
      if (d < 38) {
        if (locker && locker.occupantId) {
          game.startKillerAction(k, "open_locker", { lockerId: locker.id });
          ai.lockerSearchId = null;
          ai.state = "patrol";
          return;
        }
        // sweep around the spot
        k.facing += dt * 1.7;
        if (ai.searchTimer <= 0) {
          ai.state = "patrol";
          ai.lastKnown = null;
          ai.lockerSearchId = null;
        }
        return;
      }
      moveToward(game, k, tgt.x, tgt.y, speed, dt, false);
      if (ai.searchTimer <= 0) {
        ai.state = "patrol";
        ai.lastKnown = null;
        ai.lockerSearchId = null;
      }
      return;
    }
    ai.state = "patrol";
    return;
  }

  if (ai.state === "investigate") {
    const tgt = ai.investigatePos;
    if (!tgt || time > ai.investigateUntil) {
      ai.state = "patrol";
      return;
    }
    const d = dist(k.x, k.y, tgt.x, tgt.y);
    if (d < 34) {
      // look around then resume patrol
      k.facing += dt * 1.5;
      ai.investigateUntil = Math.min(ai.investigateUntil, time + 0.9);
      return;
    }
    moveToward(game, k, tgt.x, tgt.y, speed, dt, false);
    return;
  }

  // Close an open hatch once no immediate chase or carry takes precedence.
  if(game.hatch?.open&&ai.knownHatch){const hd=dist(k.x,k.y,ai.knownHatch.x,ai.knownHatch.y);if(hd<48&&game.startKillerAction(k,"close_hatch",{hatchId:game.hatch.id}))return;moveToward(game,k,ai.knownHatch.x,ai.knownHatch.y,speed,dt,false);return;}
  if(game.hatch?.open&&!ai.knownHatch){
    const point=ai.hatchSearchPoint||(ai.hatchSearchPoint=nextSearchPoint(game,k,ai,"hatch",null,game.getPathOpts()));
    if(dist(k.x,k.y,point.x,point.y)<30){markSearchPoint(ai,"hatch",point);ai.hatchSearchPoint=null;}
    else {moveToward(game,k,point.x,point.y,speed,dt,false);if(k.pathFailed){markSearchPoint(ai,"hatch",point);ai.hatchSearchPoint=null;ai.pathTimer=0;}}
    return;
  }

  // ---- Patrol ----
  const target = choosePatrolTarget(game, k);
  if (!target) return;
  const d = dist(k.x, k.y, target.x, target.y);

  if(target.type==="gen"&&target.id){const gen=game.generators.find(g=>g.id===target.id);if(gen&&gen.progress>50&&d<48&&!k.action&&game.canKillerAction(k,"kick_gen",{genId:gen.id})){game.startKillerAction(k,"kick_gen",{genId:gen.id});return;}if(d<40){ai.genPatrolledAt=ai.genPatrolledAt||{};ai.genPatrolledAt[target.id]=time;ai.path=null;ai.pathTimer=0;}}
  if(target.type==="gate_search"&&d<30){markSearchPoint(ai,"gates",target);ai.gateSearchPoint=null;k.vx=0;k.vy=0;ai.path=null;ai.pathTimer=0;return;}
  if(target.type==="scout"&&d<30){markSearchPoint(ai,"generators",target);ai.generatorSearchPoint=null;k.vx=0;k.vy=0;ai.path=null;ai.pathTimer=0;return;}
  if(target.type==="gate"&&d<40){
    k.vx=0;k.vy=0;k.facing+=dt*0.65;
    if(!ai.gatePatrolArrived){ai.gatePatrolArrived=true;ai.gatePatrolHoldUntil=time+3;}
    if(time>=ai.gatePatrolHoldUntil){ai.gatePatrolArrived=false;ai.gatePatrolCurrentId=null;ai.gatePatrolIndex=((ai.gatePatrolIndex||0)+1)%Math.max(1,game.gates.filter(g=>ai.knownGateIds?.includes(g.id)).length);}
    return;
  }
  if (target.type === "trapspot") {
    if (d < 30) {
      if (k.trapsLeft > 0 && k.abilityCooldown <= 0 && k.attack.phase === "ready") {
        if (game.startKillerAction(k, "place_trap", {})) return;
      }
      // no traps left or on cooldown: move on
      k.facing += dt * 0.8;
      return;
    }
  } else if (d < 40) {
    // reached patrol point — scan briefly
    k.facing += dt * 1.1;
    ai.stateTimer = (ai.stateTimer || 0) - dt;
    if (ai.stateTimer <= 0) {
      ai.patrolIndex = ((ai.patrolIndex || 0) + 1) % Math.max(1, game.generators.length);
      ai.stateTimer = 1.1;
      ai.path = null;
      ai.pathTimer = 0;
    }
    return;
  }
  moveToward(game, k, target.x, target.y, speed, dt, false);
}

function choosePatrolTarget(game,k){
 const ai=k.ai;
 if(game.powerOn){
   const known=game.gates.filter(g=>ai.knownGateIds?.includes(g.id));
   if(known.length>=2){
     let gate=known.find(g=>g.id===ai.gatePatrolCurrentId);
     if(!gate){gate=known[(ai.gatePatrolIndex||0)%known.length];ai.gatePatrolCurrentId=gate.id;ai.gatePatrolArrived=false;}
     return{type:"gate",gateId:gate.id,x:gate.side==="left"?52:WORLD_W-52,y:gate.y};
   }
   if(!ai.gateSearchPoint)ai.gateSearchPoint=nextSearchPoint(game,k,ai,"gates",null,game.getPathOpts());
   return{type:"gate_search",...ai.gateSearchPoint};
 }
 if(k.type==="trapper"&&k.trapsLeft>0&&ai.trapSpots){
   const best=ai.trapSpots.filter(sp=>!sp.placed&&!game.traps.some(t=>dist(t.x,t.y,sp.x,sp.y)<32)).map(sp=>({sp,score:dist(k.x,k.y,sp.x,sp.y)+sp.priority*105})).sort((a,b)=>a.score-b.score)[0];
   if(best&&best.score<260)return{type:"trapspot",x:best.sp.x,y:best.sp.y};
 }
 const candidates=game.generators.filter(g=>{
   if(g.repaired||game.time-(ai.genPatrolledAt?.[g.id]||-Infinity)<=16)return false;
   const intel=ai.generatorIntel?.[g.id];if(!intel)return false;
   const d=dist(k.x,k.y,g.x,g.y);
   const visibleNearby=d<=Math.min(320,game.killerDef.visionRange)&&hasLOS(game.map,k.x,k.y,g.x,g.y);
   const activelyWorked=intel.workingUntil>=game.time;
   const progressedNearby=visibleNearby&&(intel.progress||0)>0.001;
   return activelyWorked||progressedNearby;
 }).map(g=>{
   const intel=ai.generatorIntel[g.id],active=intel.workingUntil>=game.time,progress=intel.progress||0;
   return{g,score:dist(k.x,k.y,g.x,g.y)-Math.min(105,progress*0.9)-(active?90:0)};
 }).sort((a,b)=>a.score-b.score);
 const target=candidates[0]?.g;
 if(target){ai.generatorSearchPoint=null;return{type:"gen",id:target.id,x:target.x,y:target.y};}
 // No fresh generator clue? Continue a map-wide sweep instead of idling.
 // Keep the current point until reached; objectiveSearch rotates through unvisited
 // zones and resets only after the full set has been covered.
 if(!ai.generatorSearchPoint){
   ai.generatorSearchPoint=nextSearchPoint(game,k,ai,"generators",null,game.getPathOpts());
 }
 return ai.generatorSearchPoint?{type:"scout",...ai.generatorSearchPoint}:null;
}

function hasDirectRoute(game, k, tx, ty, dt) {
  const ai = k.ai, opts = game.getPathOpts();
  const targetCellX = Math.floor(tx / TILE), targetCellY = Math.floor(ty / TILE);
  if (ai.directRouteCheckedAt !== game.time) {
    ai.directRouteTimer = (ai.directRouteTimer || 0) - dt;
    ai.directRouteCheckedAt = game.time;
  }
  if (ai.directRouteTimer <= 0 || ai.directRouteOpts !== opts || ai.directRouteCellX !== targetCellX || ai.directRouteCellY !== targetCellY) {
    ai.directRouteClear = pathClear(game.map, k.x, k.y, tx, ty, opts) && hasLOS(game.map, k.x, k.y, tx, ty);
    ai.directRouteOpts = opts; ai.directRouteTimer = 0.12;
    ai.directRouteCellX = targetCellX; ai.directRouteCellY = targetCellY;
  }
  return !!ai.directRouteClear;
}

function moveToward(game, k, tx, ty, speed, dt, direct) {
  const ai = k.ai;
  const opts = game.getPathOpts();
  const d = dist(k.x, k.y, tx, ty);
  if (d < 4) {
    k.vx = 0;
    k.vy = 0;
    return;
  }
  if (hasDirectRoute(game, k, tx, ty, dt)) {
    const ang = Math.atan2(ty - k.y, tx - k.x);
    k.facing = ang;
    const stepSpeed=Math.min(speed,d/Math.max(.001,dt));
    game.moveEntity(k, Math.cos(ang) * stepSpeed, Math.sin(ang) * stepSpeed, dt);
    return;
  }
  ai.pathTimer = (ai.pathTimer || 0) - dt;
  const targetChanged = !k.pathTarget || dist(k.pathTarget.x, k.pathTarget.y, tx, ty) > 26;
  if (ai.pathTimer <= 0 || targetChanged || !k.path) {
    setPath(k, game.map, tx, ty, opts);
    ai.pathTimer = 0.55 + Math.random() * 0.2;
  }
  const v = followPath(k, speed, dt);
  if (v.stuck) {
    k.vx = 0;
    k.vy = 0;
    ai.pathTimer = 0.1;
    k.path = null;
    return;
  }
  if (v.arrived) {
    k.vx = 0;
    k.vy = 0;
    if (k.pathFailed) { ai.pathTimer = 0.15; k.path = null; }
    return;
  }
  if (v.x !== 0 || v.y !== 0) {
    if (v.dirX !== undefined) k.facing = Math.atan2(v.dirY, v.dirX);
    game.moveEntity(k, v.x, v.y, dt);
  } else {
    // A failed route is not permission to walk through an obstacle. Stop and replan.
    k.vx = 0;
    k.vy = 0;
    if (k.pathFailed) { ai.pathTimer = 0.15; k.path = null; }
  }
}

function checkPalletBlock(game, k, target) {
  if (k.attack.phase !== "ready" || k.abilityState || k.action) return false;
  const opts=game.getPathOpts();
  const dx=target.x-k.x,dy=target.y-k.y,len2=dx*dx+dy*dy;
  if(len2<1)return false;
  let best=null;
  for (const p of game.pallets) {
    if (p.state !== "down" || dist(k.x,k.y,p.x,p.y)>46) continue;
    const opposite=p.dir==="h"?(k.y-p.y)*(target.y-p.y)<0:(k.x-p.x)*(target.x-p.x)<0;
    if(!opposite)continue;
    const t=((p.x-k.x)*dx+(p.y-k.y)*dy)/len2;
    if(t<0||t>1)continue;
    const lateral=dist(p.x,p.y,k.x+dx*t,k.y+dy*t);
    if(lateral>TILE*.7)continue;
    // Prefer the actual blocking pallet, not one merely on the opposite side of the target.
    if(!best||lateral<best.lateral)best={p,lateral};
  }
  return !!best && !pathClear(game.map,k.x,k.y,target.x,target.y,opts) && !!game.startKillerAction(k,"break_pallet",{palletId:best.p.id});
}

function checkWindowVault(game, k, target, dt) {
  if (k.attack.phase !== "ready" || k.carryingId || k.vault || k.action) return false;
  const opts=game.getPathOpts();
  if(pathClear(game.map,k.x,k.y,target.x,target.y,opts))return false;
  let best=null;
  for (const w of game.windows) {
    const axis = w.axis === "v" ? "y" : "x";
    const killerSide = k[axis] - w[axis], targetSide = target[axis] - w[axis];
    if (killerSide * targetSide >= 0 || dist(target.x,target.y,w.x,w.y)>175 || dist(k.x,k.y,w.x,w.y)>210) continue;
    const approach={x:w.x,y:w.y};approach[axis]+=Math.sign(killerSide)*32;
    const landing={x:w.x,y:w.y};landing[axis]-=Math.sign(killerSide)*32;
    if(!pathClear(game.map,k.x,k.y,approach.x,approach.y,opts)||
       !pathClear(game.map,landing.x,landing.y,target.x,target.y,opts))continue;
    const score=dist(k.x,k.y,approach.x,approach.y)+dist(landing.x,landing.y,target.x,target.y);
    if(!best||score<best.score)best={w,approach,score};
  }
  if(!best)return false;
  const ai=k.ai, key=best.w.id+":"+Math.floor(target.x/TILE)+":"+Math.floor(target.y/TILE);
  if(ai.windowRouteKey!==key||game.time>=(ai.windowRouteAt||0)){
    const route=findPath(game.map,k.x,k.y,target.x,target.y,opts);
    let walked=0,x=k.x,y=k.y;
    for(const point of route){walked+=dist(x,y,point.x,point.y);x=point.x;y=point.y;}
    ai.windowRouteDistance=route.length&&dist(x,y,target.x,target.y)<36?walked:Infinity;
    ai.windowRouteKey=key;ai.windowRouteAt=game.time+.5;
  }
  const vaultEquivalent=best.score+game.killerDef.vaultTime*k.speed;
  if(ai.windowRouteDistance+18<vaultEquivalent)return false;
  if(startVault(game,k,"window",best.w))return true;
  moveToward(game,k,best.approach.x,best.approach.y,k.speed,dt,true);
  return true;
}

function nearUnplacedSpot(k, x, y, r) {
  if (!k.ai.trapSpots) return false;
  for (const sp of k.ai.trapSpots) {
    if (!sp.placed && dist(x, y, sp.x, sp.y) <= r) return sp;
  }
  return false;
}

function findBestHook(game, k) {
  const ai = k.ai;
  const available = h => h && !h.survivorId && game.time >= (h.cooldownUntil || 0) && game.time >= (h.sabotagedUntil || 0);
  // Reuse an eligible target for a short interval instead of running A* on every tick.
  const cached = game.hooks.find(h => h.id === ai.carryHookId);
  if (ai.carryHookSurvivorId === k.carryingId && game.time < (ai.carryHookCheckAt || 0) && available(cached) && !k.pathFailed) return cached;
  const opts = game.getPathOpts();
  const candidates = game.hooks.filter(available).map(h => ({h, d:dist(k.x,k.y,h.x,h.y)})).sort((a,b)=>a.d-b.d);
  let best = null, bestD = Infinity;
  for (const {h,d} of candidates) {
    // Euclidean distance is a lower bound on any walking route.
    if (d >= bestD) break;
    let distance = d;
    if (!pathClear(game.map,k.x,k.y,h.x,h.y,opts)) {
      const route = findPath(game.map,k.x,k.y,h.x,h.y,opts);
      if (!route.length || dist(route.at(-1).x,route.at(-1).y,h.x,h.y)>42) continue;
      let x=k.x,y=k.y; distance=0;
      for (const point of route) { distance+=dist(x,y,point.x,point.y); x=point.x;y=point.y; }
      distance+=dist(x,y,h.x,h.y);
    }
    if (distance < bestD) {bestD=distance;best=h;}
  }
  // If a temporary obstacle cuts off every route, keep a target so pallet-breaking/path replanning can recover.
  if (!best) best = candidates[0]?.h || null;
  ai.carryHookId=best?.id||null;
  ai.carryHookSurvivorId=k.carryingId;
  ai.carryHookCheckAt=game.time+1.2;
  return best;
}
