// Shared gameplay interaction helpers (used by Game, player input, and AI)
import { SURVIVOR_BASE, TILE } from "./config";
import { hasLOS } from "./navigation";
import { originalEvent, originalFactor, originalFlag, originalHasGreat, originalKillerAura, originalSurvivorAura } from "./originalPerks.js";

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function getMods(game, entity) {
  if (!entity) return game.emptyMods;
  if (entity.kind === "survivor") {
    if (entity.isPlayer) return game.playerMods;
    return entity.mods || game.emptyMods;
  }
  return entity.mods || game.emptyMods;
}

// Interaction eligibility is shared by context prompts, AI and action resolution.
export function canWork(game, s) {
  return !!s && ["healthy", "injured"].includes(s.status) && !s.inLockerId &&
    !s.vault && game.time >= (s.pinnedUntil || 0);
}

export function canHealOther(game, s, target) {
  return canWork(game, s) && target !== s && canWork(game, target) &&
    target.status === "injured" && !getMods(game, target).noMither &&
    !game.hasStatusEffect(target, "broken");
}

export function clearSurvivorWork(s, keepRecovery = false) {
  for (const key of ["repairTargetId", "originalRepairId", "healingTargetId",
    "rescueTargetId", "reviveTargetId", "sabotageTargetId", "totemTargetId", "openingGateId"]) s[key] = null;
  s.selfHealing = false;
  s.removingImplant = false;
  if (!keepRecovery) {
    s.recovering = false;
    s.hatchInteracting = false;
  }
  s.skillCheck = null;
  if (s.ai) s.ai.pendingSkill = null;
}

function validSkillTarget(game, s, check) {
  if (!canWork(game, s) || !check) return false;
  if (check.targetType === "heal") {
    const target = game.survivors.find(o => o.id === check.targetId);
    return target === s ? game.canSelfHeal(s) :
      canHealOther(game, s, target) && dist(s.x, s.y, target.x, target.y) < 46;
  }
  const gen = game.generators.find(g => g.id === check.genId);
  return !!gen && !gen.repaired && !gen.blockedPermanently && !game.powerOn &&
    game.time >= (gen.blockedUntil || 0) && dist(s.x, s.y, gen.x, gen.y) < 52;
}

export function nearestOf(list, x, y, maxDist, filter) {
  let best = null;
  let bestD = maxDist;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (filter && !filter(o)) continue;
    const d = dist(x, y, o.x, o.y);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best ? { obj: best, d: bestD } : null;
}

export function addClue(game, x, y, type) {
  game.clues.push({ x, y, type, t: game.time });
  if (game.clues.length > 40) game.clues.shift();
  game.noiseEvents.push({ x, y, type, t: game.time });
  if (game.noiseEvents.length > 30) game.noiseEvents.shift();
}

// ---- Generator helpers ----
export function genRepairMultiplier(n) {
  const arr = SURVIVOR_BASE.repairStack;
  return arr[Math.max(0, Math.min(arr.length - 1, n - 1))];
}

export function startSkillCheck(game, s, gen) {
  const mods = getMods(game, s);
  const killerMods = game.killer?.mods || game.emptyMods;
  const unnervingActive = !!killerMods.unnervingPresence && dist(s.x, s.y, game.killer.x, game.killer.y) <= 32 * 28;
  const skillContext={gen,survivor:s};
  const customZone=originalFactor(game,s,"skillZone",skillContext)*originalFactor(game,game.killer,"killerSkillZone",skillContext);
  const customSweep=originalFactor(game,s,"skillSweep",skillContext)*originalFactor(game,game.killer,"killerSkillSweep",skillContext);
  const customBonus=originalFactor(game,s,"bonusZone",skillContext);
  if (game.cheats?.noSkillChecks) {
    gen.progress = Math.min(100, gen.progress + SURVIVOR_BASE.skillBonus + (mods.skillBonus || 0) + (mods.bonusSkillProgress || 0));
    game.spawnBurst(gen.x, gen.y, "#facc15", 5);
    s.skillTimer = SURVIVOR_BASE.skillIntervalMin + Math.random() * (SURVIVOR_BASE.skillIntervalMax - SURVIVOR_BASE.skillIntervalMin);
    return;
  }
  if (s.isPlayer && !game.config?.simulationAI) {
    const killerPressure = (game.killer?.mods?.skillZonePressure || 1) * (unnervingActive ? 0.4 : 1);
    const zoneWidth = Math.PI * 2 * SURVIVOR_BASE.skillZone * mods.skillZone * killerPressure * customZone;
    s.skillCheck = {
      genId: gen.id,
      zoneStart: Math.random() * Math.PI * 2,
      zoneWidth,
      bonusZoneWidth: (mods.bonusSkillZone > 1 || mods.bonusSkillProgress > 0 || mods.hyperfocus || mods.fastTrack || originalHasGreat(game,s)) ? Math.min(zoneWidth * .6, zoneWidth * 0.2 * (mods.bonusSkillZone || 1) * customBonus) : 0,
      bonusZoneStart: zoneWidth * 0.4,
      elapsed: 0,
      duration: SURVIVOR_BASE.skillSweep / (mods.skillSweepSpeed || 1) / (game.killer?.mods?.skillSweepSpeed || 1) / (unnervingActive ? 1.1 : 1) / (mods.hyperfocus ? 1 + (s.hyperfocusStacks || 0) * 0.04 : 1) / customSweep,
    };
    game.audio.skillCheckStart();
  } else {
    // AI auto-resolves after a short beat
    const baseChance = game.config?.simulationAI && s.isPlayer ? 0.94 : (s.archetype ? s.archetype.skillChance : 0.8);
    const pressure = (game.killer?.mods?.skillZonePressure || 1) * (unnervingActive ? 0.4 : 1);
    const chance = Math.max(0.05, Math.min(0.98, (baseChance * pressure + Math.max(0, mods.skillZone - 1) * 0.2) * Math.min(1.15,customZone) / customSweep));
    s.ai.pendingSkill = { genId: gen.id, at: game.time + 0.45, willSucceed: Math.random() < chance, willBonus: Math.random() < Math.min(.60,.25*customBonus) };
  }
  const interval = SURVIVOR_BASE.skillIntervalMin + Math.random() * (SURVIVOR_BASE.skillIntervalMax - SURVIVOR_BASE.skillIntervalMin);
  s.skillTimer = interval / (mods.hyperfocus ? 1 + (s.hyperfocusStacks || 0) * 0.04 : 1) / (unnervingActive ? 1.1 : 1);
}

export function startHealingSkillCheck(game, s, target) {
  const mods = getMods(game, s);
  const killerMods = game.killer?.mods || game.emptyMods;
  const unnervingActive = !!killerMods.unnervingPresence && dist(s.x, s.y, game.killer.x, game.killer.y) <= 32 * 28;
  const pressure = (killerMods.skillZonePressure || 1) * (unnervingActive ? 0.4 : 1);
  const skillContext={survivor:s,target};
  const customZone=originalFactor(game,s,"skillZone",skillContext)*originalFactor(game,game.killer,"killerSkillZone",skillContext);
  const customSweep=originalFactor(game,s,"skillSweep",skillContext)*originalFactor(game,game.killer,"killerSkillSweep",skillContext);
  const zoneWidth = Math.PI * 2 * SURVIVOR_BASE.skillZone * mods.skillZone * pressure * customZone;
  const duration = SURVIVOR_BASE.skillSweep / (mods.skillSweepSpeed || 1) / (killerMods.skillSweepSpeed || 1) / (unnervingActive ? 1.1 : 1) / (1 + (s.hyperfocusStacks || 0) * 0.04) / customSweep;
  if (s.isPlayer && !game.config?.simulationAI) {
    s.skillCheck = {
      targetType: "heal",
      targetId: target.id,
      zoneStart: Math.random() * Math.PI * 2,
      zoneWidth,
      bonusZoneWidth: zoneWidth * 0.2,
      bonusZoneStart: zoneWidth * 0.4,
      elapsed: 0,
      duration,
    };
    game.audio.skillCheckStart();
  } else {
    s.ai = s.ai || {};
    const baseChance = s.isPlayer ? 0.94 : (s.archetype ? s.archetype.skillChance : 0.8);
    s.ai.pendingSkill = {
      targetType: "heal",
      targetId: target.id,
      at: game.time + 0.45,
      willSucceed: Math.random() < Math.max(0.05, Math.min(0.98, baseChance * pressure * Math.min(1.15,customZone) / customSweep)),
      willBonus: Math.random() < 0.25,
    };
  }
}

export function resolveSkillCheck(game, s, success, bonus = false) {
  const mods = getMods(game, s);
  const check = s.skillCheck || {};
  const healingCheck = check.targetType === "heal";
  const gen = healingCheck ? null : game.generators.find((g) => g.id === check.genId);
  const healTarget = healingCheck ? game.survivors.find((survivor) => survivor.id === check.targetId) : null;
  s.skillCheck = null;
  if (!validSkillTarget(game, s, check)) return;
  const originalBefore=gen?.progress;
  if (success) {
    let hyperfocusBonus = 0;
    if (mods.hyperfocus) {
      if (bonus) {
        s.hyperfocusStacks = Math.min(6, (s.hyperfocusStacks || 0) + 1);
        hyperfocusBonus = SURVIVOR_BASE.skillBonus * 0.3 * s.hyperfocusStacks;
      } else s.hyperfocusStacks = 0;
    }
    const fastTrackBonus = gen && bonus && mods.fastTrack ? Math.min(7, s.fastTrackTokens || 0) : 0;
    if (fastTrackBonus) s.fastTrackTokens = 0;
    if (gen) {
      gen.progress = Math.min(100, gen.progress + SURVIVOR_BASE.skillBonus + (mods.skillBonus || 0) + (bonus ? (mods.bonusSkillProgress || 0) : 0) + hyperfocusBonus + fastTrackBonus);
      if (bonus && game.killer?.mods?.gearhead && game.time < (game.killer.gearheadActiveUntil || 0)) gen.gearheadRevealedUntil = game.time + 10;
      if (gen.mercilessStormActive) s.skillTimer = 0.6;
    } else {
      healTarget.healProgress = Math.min(1, (healTarget.healProgress || 0) + 0.01 + (bonus && mods.hyperfocus ? 0.003 * s.hyperfocusStacks : 0));
    }
    game.audio.skillSuccess();
    game.pushMessage(healingCheck ? "Healing skill check — great!" : "Skill check — great!");
    game.spawnBurst(healingCheck ? healTarget.x : gen.x, healingCheck ? healTarget.y : gen.y, "#22c55e", 5);
  } else {
    if (mods.hyperfocus) s.hyperfocusStacks = 0;
    if (gen) {
      const killerMods = game.killer?.mods || game.emptyMods;
      const penalty = SURVIVOR_BASE.skillFailPenalty * (killerMods.skillFailPenaltyMult || 1) * (mods.skillFailPenaltyMult || 1);
      const mercilessStormFail = !!gen.mercilessStormActive;
      gen.mercilessStormActive = false;
      gen.progress = Math.max(0, gen.progress - penalty);
      gen.blockedUntil = Math.max(gen.blockedUntil || 0, game.time + (mercilessStormFail ? 20 : SURVIVOR_BASE.skillFailStun));
      gen.regressing = false;
      game.audio.skillFail();
      game.pushMessage("Generator exploded!");
      if (killerMods.skillFailSpeedBoost > 1) game.killer.perkHasteUntil = game.time + 10;
      if (!mods.silentSkillFail) {
        addClue(game, gen.x, gen.y, "explosion");
        game.alertKillerTo(gen.x, gen.y, "explosion");
      }
      game.spawnBurst(gen.x, gen.y, "#f97316", 10);
    } else {
      healTarget.healProgress = Math.max(0, (healTarget.healProgress || 0) - 0.03);
      game.audio.skillFail();
      game.pushMessage("Healing skill check missed!");
      game.spawnBurst(healTarget.x, healTarget.y, "#f97316", 6);
    }
  }
  const context={gen,success,bonus,before:originalBefore,survivor:s,target:healTarget};
  originalEvent(game,s,"skill",context);
  originalEvent(game,game.killer,"skill_other",context);
  if (s.isPlayer && gen) s.repairBlockedUntil = game.time + 0.35;
}

export function updateSkillChecks(game, dt) {
  for (const s of game.survivors) {
    if (s.skillCheck) {
      if (!validSkillTarget(game, s, s.skillCheck)) { s.skillCheck = null; continue; }
      s.skillCheck.elapsed += dt;
      if (s.skillCheck.elapsed >= s.skillCheck.duration) resolveSkillCheck(game, s, false);
    } else if (s.ai?.pendingSkill && game.time >= s.ai.pendingSkill.at) {
      const pending = s.ai.pendingSkill;
      s.ai.pendingSkill = null;
      const healingCheck = pending.targetType === "heal";
      const gen = healingCheck ? null : game.generators.find((g) => g.id === pending.genId);
      const healTarget = healingCheck ? game.survivors.find((survivor) => survivor.id === pending.targetId) : null;
      const mods = getMods(game, s);
      const valid = healingCheck
        ? !!healTarget && healTarget.status === "injured" && (s.selfHealing || s.healingTargetId === healTarget.id)
        : !!gen && !gen.repaired && s.repairTargetId === gen.id && (s.status === "healthy" || s.status === "injured");
      if (!valid || !validSkillTarget(game, s, pending)) continue;
      const originalBefore=gen?.progress;
      if (pending.willSucceed) {
        if (mods.hyperfocus && pending.willBonus) s.hyperfocusStacks = Math.min(6, (s.hyperfocusStacks || 0) + 1);
        else if (mods.hyperfocus) s.hyperfocusStacks = 0;
        if (gen) {
          const hyperfocusBonus = mods.hyperfocus && pending.willBonus ? SURVIVOR_BASE.skillBonus * 0.3 * s.hyperfocusStacks : 0;
          const fastTrackBonus = mods.fastTrack && pending.willBonus ? Math.min(7, s.fastTrackTokens || 0) : 0;
          if (fastTrackBonus) s.fastTrackTokens = 0;
          gen.progress = Math.min(100, gen.progress + SURVIVOR_BASE.skillBonus + (mods.skillBonus || 0) + hyperfocusBonus + fastTrackBonus);
          if (pending.willBonus && game.killer?.mods?.gearhead && game.time < (game.killer.gearheadActiveUntil || 0)) gen.gearheadRevealedUntil = game.time + 10;
          if (gen.mercilessStormActive) s.skillTimer = 0.6;
          game.spawnBurst(gen.x, gen.y, "#22c55e", 4);
        } else {
          healTarget.healProgress = Math.min(1, (healTarget.healProgress || 0) + 0.01 + (mods.hyperfocus && pending.willBonus ? 0.003 * s.hyperfocusStacks : 0));
        }
      } else if (gen) {
        if (mods.hyperfocus) s.hyperfocusStacks = 0;
        const killerMods = game.killer?.mods || game.emptyMods;
        const mercilessStormFail = !!gen.mercilessStormActive;
        gen.mercilessStormActive = false;
        gen.progress = Math.max(0, gen.progress - SURVIVOR_BASE.skillFailPenalty * (killerMods.skillFailPenaltyMult || 1) * (mods.skillFailPenaltyMult || 1));
        gen.blockedUntil = Math.max(gen.blockedUntil || 0, game.time + (mercilessStormFail ? 20 : SURVIVOR_BASE.skillFailStun));
        gen.regressing = false;
        game.audio.skillFail();
        game.pushMessage(`${s.name} blew a generator!`);
        if (killerMods.skillFailSpeedBoost > 1) game.killer.perkHasteUntil = game.time + 10;
        if (!mods.silentSkillFail) {
          addClue(game, gen.x, gen.y, "explosion");
          game.alertKillerTo(gen.x, gen.y, "explosion");
        }
        game.spawnBurst(gen.x, gen.y, "#f97316", 8);
      } else {
        if (mods.hyperfocus) s.hyperfocusStacks = 0;
        healTarget.healProgress = Math.max(0, (healTarget.healProgress || 0) - 0.03);
        game.audio.skillFail();
      }
      const context={gen,success:pending.willSucceed,bonus:pending.willBonus,before:originalBefore,survivor:s,target:healTarget};
      originalEvent(game,s,"skill",context);
      originalEvent(game,game.killer,"skill_other",context);
    }
  }
}

// ---- Pallets ----
export function dropPallet(game, s, pallet) {
  if (!pallet || pallet.state !== "up" || game.time < pallet.cooldownUntil || !canWork(game,s) || dist(s.x,s.y,pallet.x,pallet.y) >= 50) return false;
  pallet.state = "down";
  pallet.animState = {type:"drop",startedAt:game.time,duration:.28};
  s.visualAction = {type:"pallet_drop",startedAt:game.time,duration:.28,targetId:pallet.id};
  pallet.dropFromSide = pallet.dir === "h"
    ? (s.y >= pallet.y ? "south" : "north")
    : (s.x >= pallet.x ? "east" : "west");
  pallet.cooldownUntil = game.time + 0.8;
  game.audio.palletDrop(pallet.x,pallet.y);
  addClue(game, pallet.x, pallet.y, "pallet");
  game.alertKillerTo(pallet.x, pallet.y, "pallet");
  const killer = game.killer;
  let stunned = false;
  if (killer && killer.status !== "stunned" && !killer.vault) {
    const mods = getMods(game, s);
    const stunDur = Math.min(3, SURVIVOR_BASE.palletStun + (mods.palletStunBonus || 0));
    if (dist(killer.x, killer.y, pallet.x, pallet.y) < SURVIVOR_BASE.palletStunRadius) {
      game.stunKiller(stunDur);
      stunned = true;
      originalEvent(game,s,"pallet_stun",{pallet,target:killer});
      originalEvent(game,killer,"pallet_stun",{pallet,target:s});
      s.stats.stuns++;
      game.pushMessage(`${s.isPlayer ? "You" : s.name} stunned the killer!`);
    }
  }
  originalEvent(game,killer,"pallet_drop",{pallet,target:s,stunned});
  game.spawnBurst(pallet.x, pallet.y, "#a16207", 6);
  return true;
}

// Use the same approach geometry for prompts, AI and execution. Enter
// through an open side, not diagonally through the wall supporting a resource.
export function getVaultLanding(game,entity,type,obj){
  if(!obj||(type!=="window"&&type!=="pallet"))return null;
  const vertical=type==="window"?obj.axis==="v":obj.dir==="h";
  const along=vertical?entity.y-obj.y:entity.x-obj.x;
  const lateral=vertical?entity.x-obj.x:entity.y-obj.y;
  if(Math.abs(along)<TILE*.5||Math.abs(lateral)>TILE*.55||
     Math.hypot(along,lateral)>(type==="window"?48:50))return null;
  const side=Math.sign(along),step=TILE;
  const fromX=obj.x+(vertical?0:side*step),fromY=obj.y+(vertical?side*step:0);
  const x=obj.x-(vertical?0:side*step),y=obj.y-(vertical?side*step:0);
  const opts=game.getPathOpts();
  if(game.map.isSolidAt(entity.x,entity.y,opts)||game.map.isSolidAt(fromX,fromY,opts)||game.map.isSolidAt(x,y,opts))return null;
  return {x,y};
}
export function startVault(game, entity, type, obj) {
  if (!obj || entity.vault || (type !== "window" && type !== "pallet")) return false;
  if (type==="pallet" && (obj.state!=="down" || game.time < (obj.cooldownUntil||0))) return false;
  if (entity.kind === "survivor" && !canWork(game,entity)) return false;
  if (entity.kind === "killer" && (entity.carryingId || entity.action || entity.abilityState || entity.attack.phase!=="ready" || type!=="window")) return false;
  if (entity.status === "stunned" || entity.status === "hooked" || entity.status === "downed" || entity.status === "carried") return false;
  const landing=getVaultLanding(game,entity,type,obj);
  if(!landing)return false;
  const {x:toX,y:toY}=landing;
  const isKiller = entity.kind === "killer";
  const mods = getMods(game, entity);
  const windowBonusReady = !isKiller && type === "window" && mods.windowVaultCooldown > 0 && game.time >= (entity.windowVaultReadyAt || 0);
  const vaultSpeed = (mods.vaultSpeed || 1) / (mods.windowVaultCooldown > 0 && !windowBonusReady ? 1.1 : 1);
  const baseTime = isKiller ? game.killerDef.vaultTime : SURVIVOR_BASE.vaultTime;
  const resilience = entity.kind === "survivor" && entity.status === "injured" && mods.resilience ? 1.09 : 1;
  const fireUpMultiplier = isKiller && mods.fireUp ? 1 + 0.08 * Math.min(5, entity.fireUpStacks || 0) : 1;
  const spineChillMultiplier = !isKiller && game.time < (entity.spineChillUntil || 0) ? 1.1 : 1;
  const originalVault={type,obj,perkSpeed:1};
  originalEvent(game,entity,"vault_start",originalVault);
  const extraVaultSpeed=Math.min(1.35,originalVault.perkSpeed*originalFactor(game,entity,"vault",{type,obj}));
  const duration = baseTime / vaultSpeed / (mods.allActionSpeed || 1) / resilience / fireUpMultiplier / spineChillMultiplier / extraVaultSpeed;
  entity.vault = {
    fromX: entity.x,
    fromY: entity.y,
    toX,
    toY,
    t: 0,
    duration,
    type,
    objId: obj.id,
    windowBonusReady,
  };
  entity.vaultKind = type;
  if (isKiller) {
    entity.status = "vaulting";
    entity.attack.phase = "ready";
    entity.attack.timer = 0;
  } else {
    entity.path = null;
    entity.stats.vaults++;
  }
  game.audio.vault(obj.x,obj.y);
  addClue(game, obj.x, obj.y, "vault");
  return true;
}

export function updateVault(game, entity, dt) {
  const v = entity.vault;
  if (!v) return false;
  v.t += dt;
  const p = Math.min(1, v.t / v.duration);
  const ease = p * p * (3 - 2 * p);
  entity.x = v.fromX + (v.toX - v.fromX) * ease;
  entity.y = v.fromY + (v.toY - v.fromY) * ease;
  if (p >= 1) {
    entity.x = v.toX;
    entity.y = v.toY;
    entity.vault = null;
    originalEvent(game,entity,"vault",{type:v.type});
    if(entity.kind==="survivor")originalEvent(game,game.killer,"survivor_vault",{type:v.type,target:entity});
    if (entity.kind === "killer") {
      entity.status = "idle";
    } else {
      const mods = getMods(game, entity);
      if (v.windowBonusReady && mods.windowVaultCooldown > 0) entity.windowVaultReadyAt = game.time + mods.windowVaultCooldown;
      if (mods.postVaultHaste > 0 && (!mods.exhaustOnVault || v.type === "window") && game.time >= (entity.postVaultReadyAt || 0) && !game.hasStatusEffect?.(entity, "exhausted")) {
        entity.hasteUntil = game.time + (mods.postVaultHasteTime || 2);
        entity.hasteMult = mods.postVaultHaste;
        game.applyStatusEffect?.(entity, "haste", mods.postVaultHasteTime || 2);
        if (mods.exhaustOnVault) game.applyStatusEffect?.(entity, "exhausted", 40);
        entity.postVaultReadyAt = game.time + (mods.postVaultCooldown || 0);
      }
      if (v.type === "pallet") {
        const pallet = game.pallets.find((pl) => pl.id === v.objId);
        if (pallet) pallet.cooldownUntil = game.time + 0.4;
      }
    }
  }
  return true;
}

export function breakPalletInstant(game, k, pallet) {
  if (!pallet || pallet.state !== "down") return;
  pallet.state = "broken";
  pallet.animState = {type:"break",startedAt:game.time,duration:.36};
  k.stats.palletsBroken++;
  originalEvent(game,k,"pallet_break",{pallet});
  game.audio.palletBreak(pallet.x,pallet.y);
  game.spawnBurst(pallet.x, pallet.y, "#a16207", 12);
  addClue(game, pallet.x, pallet.y, "pallet_break");
}

// ---- Lockers ----
export function enterLocker(game, s, locker) {
  if (!locker || locker.occupantId || !canWork(game, s) || dist(s.x, s.y, locker.x, locker.y) >= 50) return false;
  if (s.inLockerId) return false;
  if (s.status !== "healthy" && s.status !== "injured") return false;
  const enterFrom = { x: s.x, y: s.y };
  s.inLockerId = locker.id;
  s.inLockerSince = game.time;
  locker.occupantId = s.id;
  locker.animState = { type:"enter", startedAt: game.time, duration: 0.42 };
  s.visualAction = { type: "locker_enter", startedAt: game.time, duration: 0.42, fromX: enterFrom.x, fromY: enterFrom.y, toX: locker.x, toY: locker.y };
  s.x = locker.x;
  s.y = locker.y;
  s.vx = 0;
  s.vy = 0;
  clearSurvivorWork(s);
  s.path = null;
  game.audio.lockerAt?.(locker.x,locker.y);
  game.addClue(locker.x, locker.y, "locker");
  return true;
}

export function exitLocker(game, s, silent) {
  if (!s.inLockerId) return;
  const locker = game.lockers.find((l) => l.id === s.inLockerId);
  const hiddenFor = game.time - (s.inLockerSince ?? game.time);
  if (locker) locker.occupantId = null;
  s.inLockerId = null;
  s.inLockerSince = 0;
  if (locker) {
    const exitFrom = { x: locker.x, y: locker.y };
    locker.animState = { type:"exit", startedAt: game.time, duration: 0.42 };
    s.visualAction = { type: "locker_exit", startedAt: game.time, duration: 0.42, fromX: exitFrom.x, fromY: exitFrom.y, toX: locker.x, toY: locker.y };
    // place next to locker on a free side
    const offsets = [
      { x: 0, y: 30 },
      { x: 0, y: -30 },
      { x: 30, y: 0 },
      { x: -30, y: 0 },
    ];
    let placed = false;
    for (const o of offsets) {
      const nx = locker.x + o.x;
      const ny = locker.y + o.y;
      if (!game.isSolidFor(s, nx, ny)) {
        s.x = nx;
        s.y = ny;
        placed = true;
        break;
      }
    }
    if (!placed) {
      s.x = locker.x;
      s.y = locker.y + 30;
    }
    if (s.visualAction?.type === "locker_exit") {
      s.visualAction.toX = s.x;
      s.visualAction.toY = s.y;
    }
  }
  originalEvent(game,s,"locker_exit",{hiddenFor});
  if (!silent) {
    game.audio.lockerAt?.(s.x,s.y);
    game.addClue(s.x, s.y, "locker");
  }
}

// ---- Carrying / hooking ----
export function startCarry(game, k, s) {
  if (!s || k.carryingId || game.isSurvivorInvincible?.(s) || s.status !== "downed") return;
  clearSurvivorWork(s);
  s.visualAction={type:"pickup",startedAt:game.time,duration:.24,fromX:s.x,fromY:s.y};
  s.status = "carried";
  s.carriedBy = k.id;
  s.carryingId = null;
  s.recoverProgress = 0;
  s.reviveProgress = 0;
  s.wiggle = 0;
  s.wiggleCooldownUntil = 0;
  s.pinnedUntil = 0;
  s.vault = null;
  s.path = null;
  s.repairTargetId = null;
  k.carryingId = s.id;
  k.status = "carrying";
  k.action = null;
  k.path = null;
  game.pushMessage(`${k.isPlayer ? "You" : k.name} picked up ${s.isPlayer ? "you" : s.name}`);
}

export function dropCarried(game, k, reason) {
  if (!k.carryingId) return;
  const s = game.survivors.find((sv) => sv.id === k.carryingId);
  k.carryingId = null;
  k.status = "idle";
  if (!s) return;
  s.carriedBy = null;
  const fromX=s.x,fromY=s.y;
  if (s.status === "carried") s.status = "downed";
  s.x = k.x + Math.cos(k.facing) * 22;
  s.y = k.y + Math.sin(k.facing) * 22;
  const fixed = game.resolveEntityPos(s, s.x, s.y);
  s.x = fixed.x;
  s.y = fixed.y;
  s.visualAction={type:"knockdown",startedAt:game.time,duration:.30,fromX,fromY};
  s.wiggle = 0;
  if (s.adrenalinePending) game.activateAdrenaline?.(s);
  if (reason === "wiggle") {
    k.status = "stunned";
    k.stunTimer = 1.2;
    k.action = null;
    k.abilityState = null;
    k.vault = null;
    k.attack.phase = "ready";
    k.attack.timer = 0;
    k.attack.cooldown = 0;
    game.pushMessage(`${s.isPlayer ? "You" : s.name} broke free!`);
  }
}

export function hookSurvivor(game, k, s, hook) {
  if (game.isSurvivorInvincible?.(s)) {
    if (k.carryingId === s.id) k.carryingId = null;
    if (k.status === "carrying") k.status = "idle";
    return;
  }
  k.carryingId = null;
  s.carriedBy = null;
  s.status = "hooked";
  s.hookAnimationUntil = game.time + 0.85;
  s.hookId = hook.id;
  s.hookStage = (s.hookStage || 0) + 1;
  s.hookTimer = 0;
  s.hookedBy = k.id;
  s.vault = null;
  s.path = null;
  s.skillCheck = null;
  s.inLockerId = null;
  s.wiggle = 0;
  s.selfUnhookAttempts = 0;
  s.nextSelfUnhookAt = game.time + 6;
  s.x = hook.x + 4;
  s.y = hook.y + 10;
  k.status = "idle";
  k.action = null;
  k.stats.hooks++;
  if (k.mods?.devourHope && game.isHexActive?.("devour") && (k.devourTokens || 0) >= 2) k.devourHasteUntil = game.time + 10;
  if (s.id === game.obsessionId && getMods(game, s).bloodPact) {
    const replacement = game.survivors.find((survivor) => survivor.id !== s.id && !["hooked", "carried", "sacrificed", "escaped"].includes(survivor.status));
    game.obsessionId = replacement?.id || null;
  }
  if (k.mods?.noWayOut && !s.noWayOutTokenGranted) {
    k.noWayOutTokens = Math.min(4, (k.noWayOutTokens || 0) + 1);
    s.noWayOutTokenGranted = true;
  }
  for (const survivor of game.survivors) {
    if (survivor.id === s.id) continue;
    if (getMods(game, survivor).fastTrack) survivor.fastTrackTokens = Math.min(7, (survivor.fastTrackTokens || 0) + 1);
  }
  originalEvent(game,k,"hook",{target:s,hook});
  game.audio.hook();
  game.pushMessage(`${s.isPlayer ? "You are" : s.name + " is"} hooked — stage ${Math.min(3, s.hookStage)}`);
  addClue(game, hook.x, hook.y, "hook");
  game.alertKillerTo(hook.x, hook.y, "hook");
  if (s.hookStage >= 3) {
    game.sacrificeSurvivor(s, k);
  } else if (s.hookStage === 1) {
    s.hookTimer = SURVIVOR_BASE.hookStage1;
    hook.survivorId = s.id;
  } else {
    s.hookTimer = SURVIVOR_BASE.hookStage2;
    s.struggleGrip = 2.4;
    hook.survivorId = s.id;
    game.pushMessage(`${s.isPlayer ? "You" : s.name} must struggle!`);
  }
}

export function rescueSurvivor(game, s, target) {
  if (!target || target.status !== "hooked") return;
  const hook = game.hooks.find((h) => h.id === target.hookId);
  if (hook) {
    const fromX=target.x,fromY=target.y;
    hook.lastUnhookedAt = game.time;
    hook.lastUnhookedSurvivorId = target.id;
    if (game.killer?.ai) game.killer.ai.lastUnhooked = { x: hook.x, y: hook.y, t: game.time, survivorId: target.id };
    hook.survivorId = null;
    hook.cooldownUntil = game.time + 0.5;
    const dir = target.x > hook.x ? 1 : -1;
    target.x = hook.x + dir * 26;
    target.y = hook.y + 14;
    target.visualAction={type:"unhook",startedAt:game.time,duration:.38,fromX,fromY,toX:target.x,toY:target.y};
  }
  if (game.killer?.mods?.devourHope && game.isHexActive?.("devour") && hook && dist(game.killer.x, game.killer.y, hook.x, hook.y) >= 24 * 28) {
    game.killer.devourTokens = Math.min(5, (game.killer.devourTokens || 0) + 1);
    if (game.killer.devourTokens >= 3) {
      for (const survivor of game.survivors) survivor.statusEffects.exposed = Infinity;
      game.pushMessage("Hex: Devour Hope — Survivors are Exposed!");
    }
  }
  target.status = "injured";
  target.unhookedAt = game.time;
  target.bleedoutStarted = false;
  target.bleedoutTimer = 90;
  if (target.hasImplant) {
    game.applyStatusEffect?.(target, "hindered", 8);
    game.applyStatusEffect?.(target, "oblivious", 18);
    game.applyStatusEffect?.(target, "broken", 14);
  }
  target.hookTimer = 0;
  if (target.adrenalinePending) game.activateAdrenaline?.(target);
  const targetMods = getMods(game, target);
  if (targetMods.secondWind && target.secondWindArmed) {
    target.secondWindArmed = false;
    target.secondWindReadyAt = game.time + 20;
    game.applyStatusEffect?.(target, "broken", 20);
  }
  const rescuerMods = s ? getMods(game, s) : {};
  if (s && rescuerMods.deliverance && !s.deliveranceUsed) {
    s.deliverancePendingUntil = game.time + 10;
    target.deliveranceRescuerId = s.id;
  }
  const protectionTime = 4 + (targetMods.unhookProtectionTime || 0);
  target.unhookProtectionUntil = game.time + protectionTime;
  target.hitProtectionUntil = game.time + protectionTime;
  if (targetMods.unhookEnduranceTime > 0) {
    target.enduranceUntil = game.time + targetMods.unhookEnduranceTime;
    target.enduranceAvailable = true;
  }
  target.recentlyUnhookedUntil = game.time + 18;
  const unhookHasteTime = targetMods.unhookHasteTime > 0 ? targetMods.unhookHasteTime : 3;
  target.hasteUntil = game.time + unhookHasteTime;
  target.hasteMult = targetMods.unhookHaste > 1 ? targetMods.unhookHaste : 1.18;
  game.applyStatusEffect?.(target, "haste", unhookHasteTime);
  target.hookId = null;
  target.hookedBy = null;
  target.rescueProgress = 0;
  target.healProgress = 0;
  target.recoverProgress = 0;
  target.stunTimer = 0;
  if (s) s.stats.rescued++;
  if (s && rescuerMods.wellMakeIt) s.wellMakeItUntil = game.time + 90;
  if (s && rescuerMods.rescueHaste > 1) {
    const hasteUntil = game.time + (rescuerMods.rescueHasteTime || 4);
    for (const actor of [s, target]) {
      actor.hasteUntil = Math.max(actor.hasteUntil || 0, hasteUntil);
      actor.hasteMult = Math.max(actor.hasteMult || 1, rescuerMods.rescueHaste);
      game.applyStatusEffect?.(actor, "haste", rescuerMods.rescueHasteTime || 4);
    }
  }
  if(s)originalEvent(game,s,"rescue",{target});
  game.audio.escape();
  if (s) game.pushMessage(`${s.isPlayer ? "You" : s.name} rescued ${target.isPlayer ? "you" : target.name}`);
  addClue(game, target.x, target.y, "rescue");
}

// ---- Attacks ----
function recordSaveBestToken(game, k, s, isBasicAttack) {
  if (!isBasicAttack || !k.mods?.saveBest) return;
  k.perkStacks = k.perkStacks || {};
  const stacks = k.perkStacks.save_best || 0;
  k.perkStacks.save_best = s.id === game.obsessionId ? Math.max(0, stacks - 2) : Math.min(8, stacks + 1);
}

export function applyHit(game, k, s, isBasicAttack = false) {
  if (game.isSurvivorInvincible?.(s)) return false;
  if (game.mode === "survivor" && s?.isPlayer && game.cheats?.godMode) return false;
  if (!s || game.time < (s.hitProtectionUntil || 0) || s.status === "hooked" || s.status === "carried" || s.status === "sacrificed" || s.status === "escaped") return false;
  if (s.vault && s.vault.type === "window" && s.vault.t > 0.25) return false; // already through window
  if (s.inLockerId) return false;
  if (s.status === "downed") return false;
  if (s.enduranceAvailable && game.time < (s.enduranceUntil || 0)) {
    s.enduranceAvailable = false;
    s.enduranceUntil = 0;
    s.hitProtectionUntil = game.time + 1.8;
    s.hasteUntil = game.time + 1.8;
    s.hasteMult = 1.5;
    game.applyStatusEffect?.(s, "haste", 1.8);
    k.stats.hits++;
    recordSaveBestToken(game, k, s, isBasicAttack);
    if (k.ai) {
      k.ai.bloodlust = 0;
      k.ai.chaseTime = 0;
      k.ai.lastHitTargetId = s.id;
      k.ai.lastHitAt = game.time;
      k.ai.targetLastLOSTAt = game.time;
    }
    s.killerCollisionIgnoreUntil = game.time + 0.65;
    game.audio.hit(s.x,s.y);
    game.spawnBurst(s.x, s.y, "#facc15", 10);
    addClue(game, s.x, s.y, "hit");
    game.alertKillerTo(s.x, s.y, "hit");
    game.pushMessage(`${s.isPlayer ? "Your" : s.name + "'s"} Endurance absorbed the hit!`);
    return true;
  }
  const mods = getMods(game, s);
  const originalPreviousStatus=s.status;
  if (s.deliveranceRescuerId) {
    const rescuer = game.survivors.find((survivor) => survivor.id === s.deliveranceRescuerId);
    if (rescuer) { rescuer.deliverancePendingUntil = 0; rescuer.deliveranceReady = false; }
    s.deliveranceRescuerId = null;
  }
  if (mods.avoidHitChance > 0 && Math.random() < mods.avoidHitChance) {
    game.pushMessage(`${s.isPlayer ? "You" : s.name} narrowly avoided the hit!`);
    return false;
  }
  k.stats.hits++;
  recordSaveBestToken(game, k, s, isBasicAttack);
  if(k.ai){k.ai.bloodlust=0;k.ai.chaseTime=0;k.ai.lastHitTargetId=s.id;k.ai.lastHitAt=game.time;k.ai.targetLastLOSTAt=game.time;}
  s.killerCollisionIgnoreUntil=game.time+0.65;
  game.audio.hit(s.x,s.y);
  game.spawnBurst(s.x, s.y, "#ef4444", 8);
  if ((k.mods?.resetGenOnHit || k.mods?.genHitPenalty > 0) && s.repairTargetId) {
    const activeGen = game.generators.find((g) => g.id === s.repairTargetId);
    if (activeGen) {
      if (k.mods?.genHitPenalty > 0) activeGen.progress = Math.max(0, activeGen.progress - k.mods.genHitPenalty);
      else activeGen.progress = 0;
    }
    s.repairTargetId = null;
  }
  if (s.status === "healthy" && (game.hasStatusEffect?.(s, "exposed") || mods.oneHitDown || originalFlag(game,s,"oneHitDown") || (game.mode === "killer" && game.cheats?.oneHitDown))) {
    s.status = "downed";
    s.bleedoutStarted = false;
    s.bleedoutTimer = 90;
    s.recoverProgress = 0;
    s.reviveProgress = 0;
    s.path = null;
    k.stats.downs++;

  } else if (s.status === "healthy") {
    s.perkHitCount = 0;
    s.status = "injured";
    s.healProgress = 0;
    s.selfHealing = false;
    const overcomeReady = mods.overcome && !game.hasStatusEffect?.(s, "exhausted");
    const sprintDuration = overcomeReady ? 3.8 : 1.8;
    s.hasteUntil = game.time + sprintDuration;
    s.hasteMult = 1.5;
    game.applyStatusEffect?.(s, "haste", sprintDuration);
    if (overcomeReady) game.applyStatusEffect?.(s, "exhausted", 40);
    s.hitProtectionUntil = game.time + 2.2;

  } else if (s.status === "injured" && mods.extraHit && (s.perkHitCount || 0) < 1) {
    s.perkHitCount = (s.perkHitCount || 0) + 1;
    s.hasteUntil = game.time + 1.8;
    s.hasteMult = 1.5;
    game.applyStatusEffect?.(s, "haste", 1.8);
    s.hitProtectionUntil = game.time + 2.2;
    game.pushMessage(`${s.isPlayer ? "Your" : s.name + "’s"} Iron Skin absorbed the hit!`);
  } else if (s.status === "injured") {
    s.status = "downed";
    s.bleedoutStarted = false;
    s.bleedoutTimer = 90;
    s.recoverProgress = 0;
    s.reviveProgress = 0;
    s.healProgress = 0;
    s.pinnedUntil = 0;
    s.repairTargetId = null;
    s.rescueTargetId = null;
    s.reviveTargetId = null;
    s.healingTargetId = null;
    s.path = null;
    s.skillCheck = null;
    k.stats.downs++;

  }
  if (s.status === "downed") {
    clearSurvivorWork(s);
    s.pinnedUntil = 0;
    s.vault = null;
  }
  if(s.status!==originalPreviousStatus) {
    s.visualAction={type:s.status==="downed"?"knockdown":"flinch",startedAt:game.time,duration:s.status==="downed"?.30:.18,fromX:s.x,fromY:s.y};
    const context={target:s,previous:originalPreviousStatus,isBasicAttack};
    originalEvent(game,k,"hit",context);
    originalEvent(game,s,"hit",context);
  }
  if (game.killer?.mods?.gearhead) game.killer.gearheadActiveUntil = game.time + 30;
  if (s.status === "downed" && game.killer?.mods?.corruptBlock && !game.killer.corruptEnded) {
    game.killer.corruptEnded = true;
    for (const gen of game.generators) {
      if (gen.corruptBlocked) { gen.blockedUntil = game.time; gen.corruptBlocked = false; }
    }
    game.pushMessage("Corrupt Intervention ended.");
  }
  addClue(game, s.x, s.y, "hit");
  game.alertKillerTo(s.x, s.y, "hit");
  return true;
}

export function killerSight(game, k, s, rangeOverride, coneOverride) {
  if (!s || s.inLockerId || s.status === "sacrificed" || s.status === "escaped") return false;
  if(originalKillerAura(game,k,s))return true;
  const d = dist(k.x, k.y, s.x, s.y);
  const mods = k.mods || {};
  const implantAura = s.status === "implanted" ? (mods.implantAuraRangeBonus || 0) : 0;
  const range = rangeOverride ?? Math.max(game.killerDef.visionRange, game.killerAuraRange || 0, mods.auraRange || 0, implantAura);
  const near = 165;
  if (d > range && d > near) return false;
  const auraRange = Math.max(game.killerAuraRange || 0, mods.auraRange || 0, implantAura);
  if (!hasLOS(game.map, k.x, k.y, s.x, s.y) && d > near && d >= auraRange) return false;
  if (d <= near || (auraRange > 0 && d < auraRange)) return true;
  const ang = Math.atan2(s.y - k.y, s.x - k.x);
  let diff = ang - k.facing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= (coneOverride ?? game.killerDef.visionHalfAngle);
}

export function survivorSeesKiller(game, s) {
  const k = game.killer;
  if (!k || k.status === "escaped") return false;
  if(originalSurvivorAura(game,s))return true;
  const d = dist(s.x, s.y, k.x, k.y);
  if (d < 120) return true;
  if (d > 360) return false;
  return hasLOS(game.map, s.x, s.y, k.x, k.y);
}