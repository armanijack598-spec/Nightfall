// NIGHTFALL: THE LAST CIRCUIT — core configuration
export const TILE = 32;
// Compact DBD-style arena footprint; authored layouts are scaled to these bounds.
export const MAP_W = 96;
export const MAP_H = 72;
export const WORLD_W = MAP_W * TILE;
export const WORLD_H = MAP_H * TILE;

export const SURVIVOR_BASE = {
  radius: 11,
  walkSpeed: 100,
  runSpeed: 130,
  crawlSpeed: 32,
  vaultTime: 0.55,
  repairRate: 1.8, // % per second, solo; slower pacing gives the Killer time to contest objectives
  repairStack: [1, 0.82, 0.68, 0.58], // per-survivor multiplier by number repairing
  skillIntervalMin: 5.0,
  skillIntervalMax: 9.0,
  skillSweep: 1.85, // seconds for needle to sweep full circle
  skillZone: 0.14, // fraction of circle
  skillBonus: 4, // % added on success
  skillFailPenalty: 8, // % removed on failure
  skillFailStun: 1.2, // seconds repair blocked
  healTime: 8,
  selfHealTime: 12,
  reviveTime: 5,
  rescueTime: 1.1,
  selfRecoverTime: 16,
  hookStage1: 55,
  hookStage2: 38,
  struggleTapBonus: 0.4,
  struggleTapCap: 1.6, // max seconds added above remaining (approx)
  gateOpenTime: 20,
  palletDropCooldown: 1.0,
  palletStun: 2.2,
  palletStunRadius: 42,
  lockerEnterTime: 0.35,
  auraRange: 0,
};

export const KILLERS = {
  stalker: {
    id: "stalker",
    name: "The Stalker",
    title: "Swift Predator",
    description: "Fast and relentless. Senses fresh clues for longer and lunges to close gaps. Excels at chasing down isolated survivors.",
    color: "#e5484d",
    accent: "#ff8a8a",
    radius: 12,
    speed: 136,
    carryingSpeedMult: 0.86,
    attackRange: 58,
    attackArc: 1.15,
    attackWindup: 0.36,
    attackCooldown: 1.6,
    attackMissSlow: 0.35,
    vaultTime: 0.8,
    palletBreakTime: 2.3,
    visionRange: 370,
    visionHalfAngle: 1.25,
    hearingRange: 150,
    clueDuration: 7,
    soundRange: 540,
    ability: {
      name: "Shadow Rush",
      description: "• Q: charge forward and strike the first Survivor in your path.\n• C: perform a non-attacking mobility dash.\n• Two independently recharging charges; limited steering during both dashes.",
      maxCharges: 2,
      cooldown: 12,
      windup: 0.22,
      duration: 0.42,
      speedMult: 2.4,
      turnRate: 2.1,
      maxTurn: 0.55,
      mobilityRecovery: 0.55,
      hitRange: 40,
    },
    ai: {
      abandonChaseTime: 8,
      searchTime: 5,
      trapCapacity: 0,
    },
  },
  trapper: {
    id: "trapper",
    name: "The Trapper",
    title: "Patient Hunter",
    description: "Slower but tactical. Places bear traps at generators, pallets, windows and corridors. Triggered traps injure and pin survivors.",
    color: "#b45309",
    accent: "#fbbf24",
    radius: 12,
    speed: 132,
    carryingSpeedMult: 0.84,
    attackRange: 58,
    attackArc: 1.15,
    attackWindup: 0.4,
    attackCooldown: 1.75,
    attackMissSlow: 0.4,
    vaultTime: 0.95,
    palletBreakTime: 2.6,
    visionRange: 360,
    visionHalfAngle: 1.2,
    hearingRange: 140,
    clueDuration: 4.5,
    soundRange: 480,
    ability: {
      name: "Bear Trap",
      description: "• Place a trap at your feet; up to 4 can be active.\n• A Survivor who triggers it is injured and pinned for 2.4 seconds.\n• Applies Hindered (5s) and Exposed (6s).",
      cooldown: 1.6,
      maxTraps: 4,
      armTime: 1.0,
      triggerRadius: 16,
      pinTime: 2.4,
    },
    ai: {
      abandonChaseTime: 11,
      searchTime: 4,
      trapCapacity: 4,
    },
  },
  infector: {
    id: "infector", name: "The Infector", title: "The Sporebound", description: "Spray an aimable stream of spores to build infection. The power uses a limited tank that recharges after it is emptied. Survivors can let infection fade or search a Removal Station after it reaches full strength.",
    color: "#65a30d", accent: "#bef264", radius: 12, speed: 134, carryingSpeedMult: 0.85,
    attackRange: 58, attackArc: 1.15, attackWindup: 0.38, attackCooldown: 1.65, attackMissSlow: 0.38,
    vaultTime: 0.88, palletBreakTime: 2.5, visionRange: 360, visionHalfAngle: 1.2, hearingRange: 150, clueDuration: 5, soundRange: 500,
    ability: { name: "Spore Stream", description: "• Hold to spray an aimable stream of spores.\n• The stream steadily infects Survivors in its path.\n• The tank lasts 5 seconds and takes 8 seconds to recharge when empty.\n• An implanted Survivor rescued from a Hook is Hindered (8s), Oblivious (18s), and Broken (14s).", tankSeconds: 5, rechargeTime: 8, streamRange: 190, streamWidth: 29, infectionPerSecond: 38, chargeDrainPerSecond: 20 },
    implant: { firstTimer: 150, repeatTimers: [120, 90, 60, 30, 20], moveSpeedMult: 0.8, actionSpeedMult: 0.5, removalBaseTime: 4, dormancy: [240, 210, 195, 180, 165, 150], infectionDecayDelay: 12, infectionDecayRate: 2.8 },
    ai: { abandonChaseTime: 9, searchTime: 5, trapCapacity: 0 },
  },
};

export const SURVIVOR_ARCHETYPES = [
  {
    id: "cautious",
    name: "Mara",
    label: "Cautious",
    color: "#38bdf8",
    description: "Keeps distance from the killer, hides when threatened and prefers safe generators.",
    skillChance: 0.98,
    threatRadius: 315,
    fleeAt: 270,
    rescuePriority: 0.65,
    healPriority: 0.8,
    hideBonus: 0.55,
    repairWeight: 1.085,
    selfRecoverBias: 0.5,
  },
  {
    id: "aggressive",
    name: "Vex",
    label: "Aggressive",
    color: "#fb7185",
    description: "Takes risks, works near the killer, drops pallets to stun and goes for bold rescues.",
    skillChance: 0.94,
    threatRadius: 215,
    fleeAt: 185,
    rescuePriority: 0.9,
    healPriority: 0.5,
    hideBonus: 0.12,
    repairWeight: 1.0,
    selfRecoverBias: 0.35,
    palletHungry: true,
  },
  {
    id: "objective",
    name: "Iris",
    label: "Objective-Focused",
    color: "#34d399",
    description: "Lives on generators. Avoids chases, escapes early and rarely leaves a generator behind.",
    skillChance: 0.92,
    threatRadius: 250,
    fleeAt: 225,
    rescuePriority: 0.45,
    healPriority: 0.55,
    hideBonus: 0.2,
    repairWeight: 1.45,
    selfRecoverBias: 0.45,
  },
  {
    id: "team",
    name: "Sable",
    label: "Team-Oriented",
    color: "#c084fc",
    description: "Watches over the team: rescues, heals, revives and shares killer sightings.",
    skillChance: 0.93,
    threatRadius: 270,
    fleeAt: 215,
    rescuePriority: 1.25,
    healPriority: 1.15,
    hideBonus: 0.15,
    repairWeight: 0.95,
    selfRecoverBias: 0.55,
  },
];

// ---- Map definition (tile coordinates) ----
// Walls are rectangles {x1,y1,x2,y2} inclusive. Gaps carve doorways out of walls.
export const MAP_DEF = {
  wallRects: [
    // top-left room
    { x1: 2, y1: 2, x2: 11, y2: 2 },
    { x1: 2, y1: 2, x2: 2, y2: 8 },
    { x1: 11, y1: 2, x2: 11, y2: 8 },
    { x1: 2, y1: 8, x2: 11, y2: 8 },
    // top-right room
    { x1: 28, y1: 2, x2: 37, y2: 2 },
    { x1: 28, y1: 2, x2: 28, y2: 8 },
    { x1: 37, y1: 2, x2: 37, y2: 8 },
    { x1: 28, y1: 8, x2: 37, y2: 8 },
    // bottom-left room
    { x1: 2, y1: 19, x2: 11, y2: 19 },
    { x1: 2, y1: 19, x2: 2, y2: 25 },
    { x1: 11, y1: 19, x2: 11, y2: 25 },
    { x1: 2, y1: 25, x2: 11, y2: 25 },
    // bottom-right room
    { x1: 28, y1: 19, x2: 37, y2: 19 },
    { x1: 28, y1: 19, x2: 28, y2: 25 },
    { x1: 37, y1: 19, x2: 37, y2: 25 },
    { x1: 28, y1: 25, x2: 37, y2: 25 },
    // central building
    { x1: 14, y1: 10, x2: 25, y2: 10 },
    { x1: 14, y1: 17, x2: 25, y2: 17 },
    { x1: 14, y1: 10, x2: 14, y2: 17 },
    { x1: 25, y1: 10, x2: 25, y2: 17 },
    // cover blocks
    { x1: 7, y1: 11, x2: 8, y2: 12 },
    { x1: 7, y1: 15, x2: 8, y2: 16 },
    { x1: 30, y1: 11, x2: 31, y2: 12 },
    { x1: 30, y1: 15, x2: 31, y2: 16 },
    { x1: 16, y1: 4, x2: 17, y2: 4 },
    { x1: 22, y1: 4, x2: 23, y2: 4 },
    { x1: 16, y1: 23, x2: 17, y2: 23 },
    { x1: 22, y1: 23, x2: 23, y2: 23 },
    { x1: 5, y1: 14, x2: 5, y2: 14 },
    { x1: 34, y1: 14, x2: 34, y2: 14 },
  ],
  gaps: [
    { x1: 6, y1: 8, x2: 6, y2: 8 }, // top-left room bottom door
    { x1: 11, y1: 5, x2: 11, y2: 5 }, // top-left room right door
    { x1: 33, y1: 8, x2: 33, y2: 8 }, // top-right room bottom door
    { x1: 28, y1: 5, x2: 28, y2: 5 }, // top-right room left door
    { x1: 6, y1: 19, x2: 6, y2: 19 }, // bottom-left room top door
    { x1: 11, y1: 22, x2: 11, y2: 22 }, // bottom-left room right door
    { x1: 33, y1: 19, x2: 33, y2: 19 }, // bottom-right room top door
    { x1: 28, y1: 22, x2: 28, y2: 22 }, // bottom-right room left door
    { x1: 17, y1: 10, x2: 17, y2: 10 }, // central building top door
    { x1: 22, y1: 17, x2: 22, y2: 17 }, // central building bottom door
    { x1: 14, y1: 13, x2: 14, y2: 14 }, // central building left door
  ],
  windows: [
    { x: 25, y: 13 },
    { x: 25, y: 14 },
  ],
  crates: [
    { x: 9, y: 5 },
    { x: 31, y: 6 },
    { x: 4, y: 22 },
    { x: 35, y: 23 },
    { x: 20, y: 6 },
    { x: 20, y: 21 },
    { x: 12, y: 14 },
    { x: 27, y: 14 },
  ],
  generators: [
    { x: 16, y: 12 }, // inside central building
    { x: 6, y: 5 }, // top-left room
    { x: 33, y: 5 }, // top-right room
    { x: 33, y: 22 }, // bottom-right room
    { x: 5, y: 12 }, // open left field
  ],
  hooks: [
    { x: 2, y: 10 },
    { x: 37, y: 10 },
    { x: 13, y: 20 },
    { x: 26, y: 20 },
    { x: 20, y: 8 },
  ],
  pallets: [
    { x: 6, y: 8, dir: "h" },
    { x: 33, y: 8, dir: "h" },
    { x: 6, y: 19, dir: "h" },
    { x: 33, y: 19, dir: "h" },
    { x: 17, y: 10, dir: "h" },
    { x: 22, y: 17, dir: "h" },
  ],
  removalStations: [
    { x: 14, y: 5 }, { x: 24, y: 14 }, { x: 14, y: 24 }, { x: 35, y: 23 },
  ],
  lockers: [
    { x: 12, y: 3 },
    { x: 27, y: 4 },
    { x: 12, y: 24 },
    { x: 27, y: 24 },
  ],
  survivorSpawns: [
    { x: 4, y: 21 },
    { x: 9, y: 21 },
    { x: 33, y: 22 },
    { x: 35, y: 4 },
  ],
  killerSpawns: {
    stalker: { x: 20, y: 14 },
    trapper: { x: 20, y: 8 },
    infector: { x: 20, y: 14 },
  },
  gates: [
    { x: 0, y: 13, w: 1, h: 2, side: "left" },
    { x: 39, y: 13, w: 1, h: 2, side: "right" },
  ],
};

// Expand the authored arena with a four-tile safety margin on every side.
const MAP_OFFSET_X = 8;
const MAP_OFFSET_Y = 7;
for (const r of MAP_DEF.wallRects) { r.x1 += MAP_OFFSET_X; r.x2 += MAP_OFFSET_X; r.y1 += MAP_OFFSET_Y; r.y2 += MAP_OFFSET_Y; }
for (const r of MAP_DEF.gaps) { r.x1 += MAP_OFFSET_X; r.x2 += MAP_OFFSET_X; r.y1 += MAP_OFFSET_Y; r.y2 += MAP_OFFSET_Y; }
for (const key of ["windows", "crates", "generators", "hooks", "pallets", "lockers", "survivorSpawns", "removalStations"]) {
  for (const p of MAP_DEF[key]) { p.x += MAP_OFFSET_X; p.y += MAP_OFFSET_Y; }
}
for (const p of Object.values(MAP_DEF.killerSpawns)) { p.x += MAP_OFFSET_X; p.y += MAP_OFFSET_Y; }
for (const g of MAP_DEF.gates) { g.x += MAP_OFFSET_X; g.y += MAP_OFFSET_Y; }
export const TEAM_NAMES = ["Mara", "Vex", "Iris", "Sable"];
export const PLAYER_SURVIVOR_COLOR = "#f8fafc";
export const PLAYER_KILLER_COLOR = "#f97316";

export const COLORS = {
  bg: "#070b14",
  floor: "#101827",
  floorAlt: "#0d1420",
  wall: "#2b3a55",
  wallTop: "#3d5276",
  wallEdge: "#18233a",
  crate: "#3f3226",
  crateTop: "#5b4733",
  window: "#7dd3fc",
  palletUp: "#a16207",
  palletDown: "#713f12",
  generator: "#eab308",
  generatorDone: "#22c55e",
  hook: "#ef4444",
  locker: "#2563eb",
  gate: "#94a3b8",
  gatePowered: "#22c55e",
};