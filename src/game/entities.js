// Entity factories
import { SURVIVOR_BASE, SURVIVOR_ARCHETYPES, PLAYER_SURVIVOR_COLOR, TILE } from "./config";
import { tileCenter } from "./navigation";

let nextId = 1;
function id(prefix) {
  return `${prefix}${nextId++}`;
}

export function createSurvivor(opts) {
  const base = SURVIVOR_BASE;
  return {
    kind: "survivor",
    id: id("s"),
    name: opts.name,
    archetype: opts.archetype || null,
    color: opts.color || PLAYER_SURVIVOR_COLOR,
    isPlayer: !!opts.isPlayer,
    x: opts.x,
    y: opts.y,
    vx: 0,
    vy: 0,
    facing: 0,
    radius: base.radius,
    status: "healthy", // healthy | injured | downed | carried | hooked | sacrificed | escaped
    hasImplant: false,
    infection: 0,
    infectionLastHitAt: -999,
    statusEffects: {},
    selfUnhookAnimation: 0,
    nextSelfUnhookAt: 0,
    lastResortUsed: false,
    implantSearched: [],
    implantKeyBoxId: null,
    implantSearchProgress: 0,
    hookStage: 0,
    hookTimer: 0,
    selfUnhookAttempts: 0,
    selfUnhookSuccesses: 0,
    selfUnhookFailures: 0,
    bleedoutTimer: 90,
    bleedoutStarted: false,
    unbreakableUsed: false,
    hookId: null,
    hookedBy: null,
    carryingId: null, // killer id carrying this survivor
    healProgress: 0,
    recoverProgress: 0,
    reviveProgress: 0,
    rescueProgress: 0,
    struggleTaps: 0,
    skillCheck: null,
    skillTimer: 4 + Math.random() * 4,
    repairBlockedUntil: 0,
    healingBlockedUntil: 0,
    repairTargetId: null,
    healingTargetId: null,
    rescueTargetId: null,
    reviveTargetId: null,
    inLockerId: null,
    lockerCooldown: 0,
    vault: null, // { fromX, fromY, toX, toY, t, duration, type }
    palletCooldown: 0,
    hasteUntil: 0,
    hasteMult: 1,
    hitProtectionUntil: 0,
    perkCooldowns: {},
    perkFlags: {},
    perkHitCount: 0,
    postVaultReadyAt: 0,
    chasePerkReadyAt: 0,
    chasePerkTriggered: false,
    unhookProtectionUntil: 0,
    recentlyUnhookedUntil: 0,
    carriedBy: null,
    ai: {
      action: "idle",
      thinkTimer: Math.random() * 0.3,
      target: null,
      path: null,
      pathIndex: 0,
      pathTimer: 0,
      knownKiller: null, // {x, y, t}
      lastSeenKillerAt: -99,
      hideTimer: 0,
      patrolPoint: null,
      decideStamp: 0,
      loopSide: 1,
      loopUntil: 0,
      jukeUntil: 0,
      jukeSide: 1,
    },
    stats: { repaired: 0, rescued: 0, healed: 0, vaults: 0, stuns: 0, abilityUses: 0 },
    escapedAt: null,
    path: null,
    pathIndex: 0,
  };
}

export function createKiller(killerDef, spawn, mods, isPlayer) {
  return {
    kind: "killer",
    id: id("k"),
    type: killerDef.id,
    name: killerDef.name,
    isPlayer: !!isPlayer,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    facing: Math.PI / 2,
    radius: killerDef.radius,
    speed: killerDef.speed,
    status: "idle", // idle | stunned | attacking | vaulting | breaking | carrying | placing | picking | hooking
    statusEffects: {},
    carryingId: null,
    stunTimer: 0,
    attack: {
      phase: "ready", // ready | windup | recover
      timer: 0,
      cooldown: 0,
      recoveryDuration: 0,
      recoveryMinSpeed: 0.125,
      recoveryKind: null,
      dirX: 0,
      dirY: 0,
      hitDone: false,
    },
    abilityCooldown: 0,
    rushRecharges: [],
    sporeCharge: killerDef.id === "infector" ? 100 : 0,
    sporeWindup: 0,
    sporeAiFiringUntil: 0,
    corruptPurgeUntil: 0,
    perkStacks: { save_best: 0 },
    abilityState: null, // { type, timer, dirX, dirY, hitSet }
    trapsLeft: killerDef.ai.trapCapacity || 0,
    vault: null,
    action: null, // { type, timer, duration, targetId, ... }
    path: null,
    pathIndex: 0,
    mods,
    ai: {
      state: "wander",
      stateTimer: 0,
      wanderPos: null,
      wanderRefreshAt: 0,
      gatePatrolIndex: 0,
      bloodlust: 0,
      bloodlustTargetId: null,
      knownHatch: null,
      knownGeneratorIds: [],
      knownGateIds: [],
      genPatrolledAt: {},
      thinkTimer: 0,
      targetId: null,
      targetPos: null,
      lastKnown: null, // {x,y,t}
      targetLastLOSTAt: 0,
      clue: null, // {x,y,t,type}
      patrolIndex: 0,
      chaseTime: 0,
      chaseHits: 0,
      searchTimer: 0,
      trapSpots: null,
      trapSpotIndex: 0,
      pathTimer: 0,
      pathTargetKey: "",
      sawLockerId: null,
      sawLockerTimer: 0,
      checks: 0,
    },
    stats: { hits: 0, hooks: 0, kicks: 0, palletsBroken: 0, trapsPlaced: 0, trapsTriggered: 0, downs: 0, sacrifices: 0, powerUses: 0, rushAttacks: 0, rushMobilityUses: 0, rushHits: 0, rushMisses: 0 },
  };
}

export function createGenerator(pos, idx) {
  return {
    kind: "generator",
    id: `g${idx}`,
    x: pos.x,
    y: pos.y,
    progress: 0,
    repaired: false,
    regressing: false,
    regressAccum: 0,
    regressionEvents: 0,
    kickLocked: false,
    kickUnlockProgress: null,
    kickRepairUnlockProgress: null,
    blockedUntil: 0,
    repairingIds: [],
    power: 0,
  };
}

export function createHook(pos, idx) {
  return {
    kind: "hook",
    id: `h${idx}`,
    x: pos.x,
    y: pos.y,
    survivorId: null,
    cooldownUntil: 0,
    sabotagedUntil: 0,
    sabotageProgress: 0,
  };
}

export function createPallet(pos, idx) {
  const cx = pos.x * TILE + TILE / 2;
  const cy = pos.y * TILE + TILE / 2;
  return {
    kind: "pallet",
    id: `p${idx}`,
    x: cx,
    y: cy,
    tx: pos.x,
    ty: pos.y,
    dir: pos.dir || "h",
    state: "up", // up (standing, passable) | down (dropped, blocking) | broken
    cooldownUntil: 0,
    vault: null,
    breakProgress: 0,
    stunnedKillerId: null,
  };
}

export function createWindow(pos, idx) {
  const c = tileCenter(pos.x, pos.y);
  return {
    kind: "window",
    id: `w${idx}`,
    x: c.x,
    y: c.y,
    tx: pos.x,
    ty: pos.y,
    vaulters: 0,
    axis: pos.axis || "h",
  };
}

export function createLocker(pos, idx) {
  return {
    kind: "locker",
    id: `l${idx}`,
    x: pos.x * TILE + TILE / 2,
    y: pos.y * TILE + TILE / 2,
    tx: pos.x,
    ty: pos.y,
    occupantId: null,
  };
}

export function createGate(def, idx) {
  const cx = (def.x + def.w / 2) * TILE;
  const cy = (def.y + def.h / 2) * TILE;
  return {
    kind: "gate",
    id: `gate_${def.side}`,
    side: def.side,
    x: cx,
    y: cy,
    tx: def.x,
    ty: def.y,
    w: def.w,
    h: def.h,
    progress: 0,
    open: false,
    powered: false,
  };
}

export function createTrap(x, y, ownerId) {
  return {
    kind: "trap",
    id: id("t"),
    x,
    y,
    ownerId,
    armTimer: 1.0,
    armed: true,
    triggered: false,
    triggeredBy: null,
    pinTimer: 0,
    consumed: false,
  };
}

export function getArchetype(id) {
  return SURVIVOR_ARCHETYPES.find((a) => a.id === id) || SURVIVOR_ARCHETYPES[0];
}