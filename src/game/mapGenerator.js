// Constraint-based arena assembly using the MIT-licensed wavefunctioncollapse package.
// Each 7x7 macro-tile has an open perimeter, so neighboring loops always connect
// through walkable lanes. Internal wall patterns are authored to avoid sealed rooms.
import WFC from "wavefunctioncollapse";
import { MAP_DEF, MAP_W, MAP_H, TILE } from "./config";
import { buildMap } from "./navigation";
import permanentMapData from "./permanentMaps.json";

const MODULE = 7;
const PATTERNS = [
  { name: "open", weight: 0.85, walls: [] },
  { name: "long_wall", weight: 1.35, walls: [
    ...[2, 4].flatMap((y) => [1,2,3,4,5].map((x) => [x,y])), [5,3],
  ] },
  { name: "L", weight: 1.2, walls: [
    ...[2, 4].flatMap((y) => [1,2,3,4,5].map((x) => [x,y])),
    ...[2,3,4,5].map((y) => [1,y]), [5,3],
  ] },
  { name: "U", weight: 1.2, walls: [
    ...[1,2,3,4,5].flatMap((y) => [[2,y],[4,y]]), [3,2],
  ] },
  { name: "jungle_gym", weight: 1.35, walls: [
    ...[2,4].flatMap((y) => [1,2,3,4,5].map((x) => [x,y])),
    ...[2,3,4,5].map((y) => [1,y]), [5,3],
  ] },
  { name: "offset_loop", weight: 1.15, walls: [
    ...[1,2,3,4].map((x) => [x,2]), ...[2,3,4,5].map((x) => [x,4]),
    ...[2,3,4].map((y) => [1,y]), ...[4,5].map((y) => [5,y]),
  ] },
];

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
function shuffle(items, rng) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const farFrom = (point, list, gap) => list.every((other) => distance(point, other) >= gap);

const key = (x, y) => `${x},${y}`;

// Flood-fill the actual agent-clearance grid from the first survivor spawn.
// This catches enclosed pockets that pass local wall/pallet geometry checks.
export function getSpawnReachableTiles(map, layout, radius = 12) {
  const offsets = [[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius],
    [radius*.707,radius*.707],[radius*.707,-radius*.707],
    [-radius*.707,radius*.707],[-radius*.707,-radius*.707]];
  const clear = (x, y) => {
    if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) return false;
    const cx = x * TILE + TILE / 2, cy = y * TILE + TILE / 2;
    return offsets.every(([ox, oy]) => !map.isSolidAt(cx + ox, cy + oy));
  };
  const start = layout.survivorSpawns[0];
  if (!start || !clear(start.x, start.y)) return new Set();
  const queue = [{ x: start.x, y: start.y }];
  const seen = new Set([key(start.x, start.y)]);
  const dirs = [[0,-1],[1,0],[0,1],[-1,0],[-1,-1],[1,-1],[-1,1],[1,1]];
  for (let head = 0; head < queue.length; head++) {
    const point = queue[head];
    for (const [dx, dy] of dirs) {
      const x = point.x + dx, y = point.y + dy, id = key(x, y);
      if (seen.has(id) || !clear(x, y)) continue;
      if (dx && dy && (!clear(point.x + dx, point.y) || !clear(point.x, point.y + dy))) continue;
      seen.add(id);
      queue.push({ x, y });
    }
  }
  return seen;
}

function buildMacroMap(rng) {
  const columns = Math.ceil(MAP_W / MODULE);
  const rows = Math.ceil(MAP_H / MODULE);
  const tiles = PATTERNS.map((pattern) => ({
    name: pattern.name,
    symmetry: "X",
    weight: pattern.weight,
    bitmap: new Uint8Array(MODULE * MODULE * 4),
  }));
  // WFC adjacency constraints: don't repeat the same loop module directly beside itself.
  const neighbors = [];
  for (const left of PATTERNS) {
    for (const right of PATTERNS) {
      if (left.name !== right.name) neighbors.push({ left: left.name, right: right.name });
    }
  }
  const model = new WFC.SimpleTiledModel(
    { tilesize: MODULE, tiles, neighbors },
    null,
    columns,
    rows,
    false
  );
  const generated = model.generate(rng);
  if (!generated || !model.observed) throw new Error("Wave Function Collapse could not assemble a valid arena.");
  const observed = [...model.observed];
  // Ensure the four gameplay loop families exist in every generated arena.
  const required = ["long_wall", "L", "U", "jungle_gym"];
  for (const name of required) {
    const typeIndex = PATTERNS.findIndex((pattern) => pattern.name === name);
    if (observed.includes(typeIndex)) continue;
    const candidates = shuffle(observed.map((_, i) => i), rng);
    const replacement = candidates.find((index) => {
      const x = index % columns;
      const y = Math.floor(index / columns);
      const adjacent = [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]
        .filter(([nx,ny]) => nx >= 0 && ny >= 0 && nx < columns && ny < rows)
        .map(([nx,ny]) => observed[ny * columns + nx]);
      return adjacent.every((value) => value !== typeIndex);
    });
    if (replacement !== undefined) observed[replacement] = typeIndex;
  }
  return { columns, rows, observed };
}

function chooseDistributed(count, candidates, occupied, minGap, rng) {
  const regions = [];
  const xBands = [[2,17],[18,36],[37,MAP_W-3]];
  const yBands = [[2,13],[14,27],[28,MAP_H-3]];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      regions.push({ x1:xBands[col][0], x2:xBands[col][1], y1:yBands[row][0], y2:yBands[row][1] });
    }
  }
  const picked = [];
  for (const region of shuffle(regions, rng)) {
    const pool = shuffle(candidates.filter((p) =>
      p.x >= region.x1 && p.x <= region.x2 && p.y >= region.y1 && p.y <= region.y2 &&
      farFrom(p, occupied.concat(picked), minGap)
    ), rng);
    if (pool.length) picked.push(pool[0]);
    if (picked.length >= count) return picked;
  }
  for (const point of shuffle(candidates, rng)) {
    if (farFrom(point, occupied.concat(picked), minGap)) picked.push(point);
    if (picked.length >= count) break;
  }
  return picked;
}

function buildArenaCandidate(seed) {
  const rng = seededRandom(seed);
  const { columns, rows, observed } = buildMacroMap(rng);
  const layout = {
    ...MAP_DEF,
    wallRects: [],
    gaps: [],
    windows: [],
    crates: [],
    generators: [],
    hooks: [],
    pallets: [],
    gates: [
      { x: 0, y: 8 + Math.floor(rng() * (MAP_H - 18)), w: 1, h: 2, side: "left" },
      { x: MAP_W - 1, y: 8 + Math.floor(rng() * (MAP_H - 18)), w: 1, h: 2, side: "right" },
    ],
    removalStations: MAP_DEF.removalStations.map((point) => ({ ...point })),
    lockers: MAP_DEF.lockers.map((point) => ({ ...point })),
    survivorSpawns: MAP_DEF.survivorSpawns.map((point) => ({ ...point })),
    killerSpawns: Object.fromEntries(Object.entries(MAP_DEF.killerSpawns).map(([type, point]) => [type, { ...point }])),
    loopTiles: [],
    mapSeed: seed,
  };

  const protectedPoints = [
    ...layout.survivorSpawns,
    ...layout.lockers,
    ...layout.removalStations,
    ...Object.values(layout.killerSpawns),
  ];
  const wallSet = new Set();
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const moduleId = row * columns + col;
      const pattern = PATTERNS[observed[moduleId]] || PATTERNS[0];
      const x0 = col * MODULE;
      const y0 = row * MODULE;
      if (pattern.name === "open") continue;
      layout.loopTiles.push({ type: pattern.name, x: x0, y: y0, w: MODULE, h: MODULE, moduleId });
      for (const [lx, ly] of pattern.walls) {
        const x = x0 + lx;
        const y = y0 + ly;
        if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) continue;
        if (protectedPoints.some((point) => distance(point, { x, y }) < 1.65)) continue;
        wallSet.add(key(x, y));
      }
    }
  }
  layout.mapSkeleton = {
    columns, rows,
    modules: observed.map((patternIndex, moduleId) => {
      const col = moduleId % columns;
      const row = Math.floor(moduleId / columns);
      const pattern = PATTERNS[patternIndex] || PATTERNS[0];
      const edge = row === 0 || col === 0 || row === rows - 1 || col === columns - 1;
      const landmark = !edge && col >= Math.floor(columns / 2) - 1 && col <= Math.floor(columns / 2) &&
        row >= Math.floor(rows / 2) - 1 && row <= Math.floor(rows / 2);
      return {
        moduleId, col, row, prefabId: pattern.name,
        role: edge ? "edge" : landmark ? "landmark" : pattern.name === "open" ? "filler" : "maze",
        rotation: 0,
      };
    }),
  };
  layout.wallRects = [...wallSet].map((value) => {
    const [x, y] = value.split(",").map(Number);
    return { x1:x, y1:y, x2:x, y2:y };
  });

  let base = buildMap(layout);
  const reachable = getSpawnReachableTiles(base, layout);
  const spawnPoints = [...layout.survivorSpawns, ...Object.values(layout.killerSpawns)];
  layout.spawnConnectivity = spawnPoints.every((point) => reachable.has(key(point.x, point.y)));
  const palletCandidates = [];
  for (const loop of layout.loopTiles) {
    for (let y = loop.y + 1; y <= loop.y + 5; y++) {
      for (let x = loop.x + 1; x <= loop.x + 5; x++) {
        // Keep pallet support walls off the arena border: randomized exit gates
        // replace border-wall tiles and must never invalidate a pallet anchor.
        if (x <= 1 || x >= MAP_W - 2 || y <= 1 || y >= MAP_H - 2) continue;
        if (base.tileAt(x, y) !== 0 || !reachable.has(key(x, y))) continue;
        const north = base.tileAt(x, y - 1) === 1;
        const south = base.tileAt(x, y + 1) === 1;
        const west = base.tileAt(x - 1, y) === 1;
        const east = base.tileAt(x + 1, y) === 1;
        if (north && south && base.tileAt(x - 1, y) === 0 && base.tileAt(x + 1, y) === 0 && reachable.has(key(x - 1, y)) && reachable.has(key(x + 1, y))) {
          palletCandidates.push({ x, y, dir:"v", moduleId:loop.moduleId });
        } else if (west && east && base.tileAt(x, y - 1) === 0 && base.tileAt(x, y + 1) === 0 && reachable.has(key(x, y - 1)) && reachable.has(key(x, y + 1))) {
          palletCandidates.push({ x, y, dir:"h", moduleId:loop.moduleId });
        }
      }
    }
  }
  const pallets = selectPallets(palletCandidates, protectedPoints, rng, layout.loopTiles);
  layout.pallets = pallets;
  layout.palletSpots = palletCandidates;

  const palletSupportWalls = new Set();
  for (const point of pallets) {
    if (point.dir === "v") {
      palletSupportWalls.add(key(point.x, point.y - 1));
      palletSupportWalls.add(key(point.x, point.y + 1));
    } else {
      palletSupportWalls.add(key(point.x - 1, point.y));
      palletSupportWalls.add(key(point.x + 1, point.y));
    }
  }
  const windowCandidates = [];
  for (const loop of layout.loopTiles) {
    for (let y = loop.y + 1; y <= loop.y + 5; y++) {
      for (let x = loop.x + 1; x <= loop.x + 5; x++) {
        if (base.tileAt(x, y) !== 1 || palletSupportWalls.has(key(x, y))) continue;
        const horizontal = base.tileAt(x - 1, y) === 0 && base.tileAt(x + 1, y) === 0 &&
          base.tileAt(x, y - 1) === 1 && base.tileAt(x, y + 1) === 1 &&
          base.tileAt(x - 2, y) === 0 && base.tileAt(x + 2, y) === 0;
        const vertical = base.tileAt(x, y - 1) === 0 && base.tileAt(x, y + 1) === 0 &&
          base.tileAt(x - 1, y) === 1 && base.tileAt(x + 1, y) === 1 &&
          base.tileAt(x, y - 2) === 0 && base.tileAt(x, y + 2) === 0;
        if (horizontal && reachable.has(key(x - 1, y)) && reachable.has(key(x + 1, y))) windowCandidates.push({ x, y, axis:"h", moduleId:loop.moduleId });
        else if (vertical && reachable.has(key(x, y - 1)) && reachable.has(key(x, y + 1))) windowCandidates.push({ x, y, axis:"v", moduleId:loop.moduleId });
      }
    }
  }
  const windows = selectWindows(windowCandidates, base, reachable, pallets, rng, layout.loopTiles);
  layout.windows = windows;
  layout.windowSpots = windowCandidates;

  base = buildMap(layout);
  const floor = [];
  for (let y = 2; y < MAP_H - 2; y++) {
    for (let x = 2; x < MAP_W - 2; x++) {
      if (base.tileAt(x, y) !== 0 || !reachable.has(key(x, y))) continue;
      const openNeighbors = [[1,0],[-1,0],[0,1],[0,-1]]
        .filter(([dx,dy]) => base.tileAt(x + dx, y + dy) === 0).length;
      const point = { x, y };
      if (openNeighbors >= 3 && farFrom(point, protectedPoints, 1.9) &&
          farFrom(point, pallets, 2.2) && farFrom(point, windows, 2.2)) floor.push(point);
    }
  }
  const generators = chooseDistributed(7, floor, [], 4.5, rng);
  if (generators.length < 7) {
    for (const point of shuffle(floor, rng)) {
      if (farFrom(point, generators, 3.2)) generators.push(point);
      if (generators.length >= 7) break;
    }
  }
  layout.generators = generators.slice(0, 7);
  layout.generatorSpots = floor;

  let hookCandidates = floor.filter((point) => farFrom(point, layout.generators, 2.4));
  let hooks = chooseDistributed(9, hookCandidates, [], 3.2, rng);
  if (hooks.length < 9) {
    hookCandidates = floor.filter((point) => farFrom(point, layout.generators, 1.7));
    hooks = chooseDistributed(9, hookCandidates, [], 2.4, rng);
  }
  layout.hooks = hooks.slice(0, 9);
  layout.hookSpots = hookCandidates;
  layout.placementSockets = {
    pallets: palletCandidates.map((point) => ({ ...point, kind: "pallet" })),
    windows: windowCandidates.map((point) => ({ ...point, kind: "window" })),
    generators: floor.map((point) => ({ ...point, kind: "generator" })),
    hooks: hookCandidates.map((point) => ({ ...point, kind: "hook" })),
  };
  layout.chaseBudget = scoreChaseResourceBudget(layout);
  return layout;
}

// Build a fixed catalogue once per app session. Seeds and scoring rules are
// version-controlled, so the same three base layouts are selected consistently.
const CANDIDATE_SEEDS = [
  0x14a72c91, 0x2b6d90e3, 0x3f81a5c7, 0x47c2d109, 0x58e31b6d,
  0x69f4c2a1, 0x71a83d5f, 0x82b9e407, 0x93c15a2b, 0xa4d26f81,
  0xb5e37a49, 0xc6f481d3, 0xd70892e5, 0xe819a3b7, 0xf92ab4c1,
  0x0a3bc5d7, 0x1b4cd6e9, 0x2c5de7fb, 0x3d6ef80d, 0x4e7f091f,
  0x5f801a31, 0x60912b43, 0x71a23c55, 0x82b34d67,
];
const REQUIRED_LOOPS = ["long_wall", "L", "U", "jungle_gym"];
const MAP_SCALE = 2;
function scalePermanentValue(value) {
  if (Array.isArray(value)) return value.map(scalePermanentValue);
  if (!value || typeof value !== "object") return value;
  const next = {};
  for (const [key, child] of Object.entries(value)) {
    if (["x", "y", "x1", "y1", "w", "h"].includes(key)) {
      next[key] = typeof child === "number" ? child * MAP_SCALE : scalePermanentValue(child);
    } else if (key === "x2" || key === "y2") {
      next[key] = typeof child === "number" ? child * MAP_SCALE + MAP_SCALE - 1 : scalePermanentValue(child);
    } else {
      next[key] = scalePermanentValue(child);
    }
  }
  return next;
}
const permanentMapCache = permanentMapData.maps.map((record) => scalePermanentValue(record));

function analyzeWalkableGraph(map, reachable) {
  const nodes = [...reachable].map((id) => {
    const [x, y] = id.split(",").map(Number);
    return { x, y, id };
  });
  let edges = 0, deadEnds = 0, junctions = 0;
  const degree = new Map();
  for (const node of nodes) {
    const neighbors = [[1,0],[-1,0],[0,1],[0,-1]]
      .filter(([dx,dy]) => reachable.has(key(node.x + dx, node.y + dy)));
    degree.set(node.id, neighbors.length);
    edges += neighbors.length;
    if (neighbors.length <= 1) deadEnds++;
    if (neighbors.length >= 3) junctions++;
  }
  // Count independent cycles in the reachable movement graph. This is a
  // useful proxy for route choice, not a claim that every cycle is a safe loop.
  const cycleRank = Math.max(0, Math.round(edges / 2) - nodes.length + 1);
  return {
    nodes, degree, cycleRank,
    deadEndRatio: nodes.length ? deadEnds / nodes.length : 1,
    junctionRatio: nodes.length ? junctions / nodes.length : 0,
  };
}

function shortestPathDistances(start, graph) {
  const distances = new Map([[key(start.x, start.y), 0]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const point = queue[head];
    const nextDistance = distances.get(key(point.x, point.y)) + 1;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const id = key(point.x + dx, point.y + dy);
      if (!graph.has(id) || distances.has(id)) continue;
      distances.set(id, nextDistance);
      queue.push({ x: point.x + dx, y: point.y + dy });
    }
  }
  return distances;
}

function averagePairDistance(points, graph) {
  if (points.length < 2) return 0;
  let total = 0, pairs = 0;
  for (let i = 0; i < points.length; i++) {
    const distances = shortestPathDistances(points[i], graph);
    for (let j = i + 1; j < points.length; j++) {
      const value = distances.get(key(points[j].x, points[j].y));
      if (Number.isFinite(value)) { total += value; pairs++; }
    }
  }
  return pairs ? total / pairs : 0;
}

function sectorCoverage(points) {
  const sectors = new Set();
  for (const point of points) {
    const col = Math.min(2, Math.max(0, Math.floor(point.x / MAP_W * 3)));
    const row = Math.min(2, Math.max(0, Math.floor(point.y / MAP_H * 3)));
    sectors.add(row * 3 + col);
  }
  return sectors.size;
}


// 3x3 regional chase-resource budget. Loop families contribute baseline safety;
// pallets and windows consume additional budget so strong resources cannot pile
// into one corner while other regions become dead zones.
const LOOP_SAFETY = { open: 0, long_wall: 0.35, L: 0.45, U: 0.55, jungle_gym: 0.6, offset_loop: 0.4 };
function sectorIndex(point) {
  const col = Math.min(2, Math.max(0, Math.floor(point.x / MAP_W * 3)));
  const row = Math.min(2, Math.max(0, Math.floor(point.y / MAP_H * 3)));
  return row * 3 + col;
}
export function scoreChaseResourceBudget(layout) {
  const sectors = Array.from({ length: 9 }, (_, index) => ({
    index, loops: 0, strongLoops: 0, pallets: 0, windows: 0, resourceUnits: 0,
  }));
  for (const loop of layout.loopTiles || []) {
    const sector = sectors[sectorIndex({ x: loop.x + loop.w / 2, y: loop.y + loop.h / 2 })];
    const strength = LOOP_SAFETY[loop.type] || 0;
    sector.loops++;
    sector.resourceUnits += strength;
    if (strength >= 0.5) sector.strongLoops++;
  }
  for (const point of layout.pallets || []) {
    const sector = sectors[sectorIndex(point)];
    sector.pallets++;
    sector.resourceUnits += 1.35;
  }
  for (const point of layout.windows || []) {
    const sector = sectors[sectorIndex(point)];
    sector.windows++;
    sector.resourceUnits += 1;
  }
  const active = sectors.filter((sector) => sector.loops > 0);
  const coveredSectors = sectors.filter((sector) => sector.pallets + sector.windows > 0).length;
  const overloadedSectors = active.filter((sector) =>
    sector.resourceUnits > 4.2 || sector.strongLoops > 3 || sector.pallets > 2 || sector.windows > 2
  ).length;
  const underServedSectors = active.filter((sector) =>
    sector.pallets + sector.windows === 0 && sector.loops >= 2
  ).length;
  const averageUnits = active.length
    ? active.reduce((sum, sector) => sum + sector.resourceUnits, 0) / active.length
    : 0;
  const variance = active.length
    ? active.reduce((sum, sector) => sum + (sector.resourceUnits - averageUnits) ** 2, 0) / active.length
    : 0;
  const balanceScore = Math.max(0, Math.min(100,
    100 - overloadedSectors * 18 - underServedSectors * 8 - Math.sqrt(variance) * 8
  ));
  return {
    sectors,
    coveredSectors,
    overloadedSectors,
    underServedSectors,
    balanceScore: Math.round(balanceScore),
  };
}

function scoreArenaCandidate(layout) {
  const geometry = buildMap({ ...layout, windows: [], gates: [], crates: [] });
  const reachable = getSpawnReachableTiles(geometry, layout);
  const graph = new Set(reachable);
  const topology = analyzeWalkableGraph(geometry, reachable);
  let floorCount = 0;
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) if (geometry.tileAt(x, y) === 0) floorCount++;
  }
  const reachableRatio = floorCount ? reachable.size / floorCount : 0;
  const spawnPoints = [...layout.survivorSpawns, ...Object.values(layout.killerSpawns)];
  const spawnConnectivity = spawnPoints.every((point) => reachable.has(key(point.x, point.y)));
  const loopFamilies = new Set(layout.loopTiles.map((loop) => loop.type));
  const loopVariety = REQUIRED_LOOPS.filter((name) => loopFamilies.has(name)).length;
  const loopCount = layout.loopTiles.length;
  const genDistances = averagePairDistance(layout.generatorSpots || layout.generators || [], graph);
  const spawnGenDistances = layout.survivorSpawns.map((spawn) =>
    averagePairDistance([spawn, ...(layout.generatorSpots || layout.generators || [])], graph)
  );
  const objectiveSpread = sectorCoverage(layout.generatorSpots || layout.generators || []);
  const loopSpread = sectorCoverage(layout.loopTiles.map((loop) => ({
    x: loop.x + loop.w / 2, y: loop.y + loop.h / 2,
  })));
  const routeOptionScore = Math.min(1,
    ((layout.palletSpots?.length || 0) + (layout.windowSpots?.length || 0) * 1.25) / 24
  );
  const patrolDistanceScore = Math.max(0, 1 - Math.abs(genDistances - 24) / 42);
  const topologyScore = Math.min(1, topology.cycleRank / 150);
  const deadEndPenalty = Math.max(0, topology.deadEndRatio - 0.16);
  const sectorScore = (objectiveSpread / 9) * 0.6 + (loopSpread / 9) * 0.4;
  const chaseBudget = scoreChaseResourceBudget(layout);
  const chaseBudgetScore = chaseBudget.balanceScore / 100;
  const spawnTravelScore = spawnGenDistances.length
    ? Math.min(1, spawnGenDistances.reduce((a, b) => a + b, 0) / spawnGenDistances.length / 34)
    : 0;
  const score = Math.round(
    (loopVariety / 4) * 18 +
    (spawnConnectivity ? 12 : 0) +
    Math.min(1, reachableRatio / 0.62) * 8 +
    Math.min(1, loopCount / 18) * 5 +
    routeOptionScore * 14 +
    topologyScore * 10 +
    patrolDistanceScore * 9 +
    sectorScore * 8 +
    chaseBudgetScore * 8 +
    spawnTravelScore * 6 +
    Math.min(1, (layout.generatorSpots?.length || 0) / 7) * 3 +
    Math.min(1, (layout.hookSpots?.length || 0) / 9) * 2 -
    deadEndPenalty * 10
  );
  return {
    score: Math.max(0, Math.min(100, score)),
    metrics: {
      loopVariety, loopCount, reachableRatio: Number(reachableRatio.toFixed(3)),
      spawnConnectivity, palletSpots: layout.palletSpots?.length || 0,
      windowSpots: layout.windowSpots?.length || 0,
      generatorSpots: layout.generatorSpots?.length || 0,
      hookSpots: layout.hookSpots?.length || 0,
      graphNodes: topology.nodes.length,
      cycleRank: topology.cycleRank,
      deadEndRatio: Number(topology.deadEndRatio.toFixed(3)),
      junctionRatio: Number(topology.junctionRatio.toFixed(3)),
      objectiveSectorCoverage: objectiveSpread,
      loopSectorCoverage: loopSpread,
      averageGeneratorPathDistance: Number(genDistances.toFixed(1)),
      chaseBudgetScore: chaseBudget.balanceScore,
      chaseResourceSectorCoverage: chaseBudget.coveredSectors,
      overloadedChaseSectors: chaseBudget.overloadedSectors,
      underServedChaseSectors: chaseBudget.underServedSectors,
      chaseResourceSectors: chaseBudget.sectors,
    },
  };
}


// Offline build-time generation: run from scripts/build-permanent-maps.mjs.
export function generatePermanentMapAssets() {
  const candidates = [];
  for (const seed of CANDIDATE_SEEDS) {
    try {
      const layout = buildArenaCandidate(seed);
      const rating = scoreArenaCandidate(layout);
      const m = rating.metrics;
      if (m.spawnConnectivity && m.loopVariety >= 4 && m.palletSpots >= 6 &&
          m.windowSpots >= 4 && m.generatorSpots >= 7 && m.hookSpots >= 9) {
        candidates.push({ layout, score: rating.score, metrics: rating.metrics });
      }
    } catch (error) {
      // Invalid candidates are excluded from the permanent catalogue.
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.layout.mapSeed - b.layout.mapSeed);
  if (candidates.length < 3) throw new Error("Fewer than three maps passed offline validation: " + candidates.length);
  return candidates.slice(0, 3).map((candidate, index) => ({
    ...candidate,
    id: "nightfall-" + (index + 1),
    name: ["The Overgrowth", "The Broken Circuit", "The Hollow Grounds"][index],
  }));
}
function getPermanentMaps() {
  if (!Array.isArray(permanentMapCache) || permanentMapCache.length !== 3) {
    throw new Error("Nightfall permanent map catalogue is missing or invalid.");
  }
  return permanentMapCache;
}

function clonePoints(points) {
  return (points || []).map((point) => ({ ...point }));
}

function selectPallets(candidates, protectedPoints, rng, loopTiles = []) {
  const picked = [];
  const modules = new Set();
  const sectorCounts = Array(9).fill(0);
  const loopStrength = Array(9).fill(0);
  for (const loop of loopTiles) {
    const sector = sectorIndex({ x: loop.x + loop.w / 2, y: loop.y + loop.h / 2 });
    loopStrength[sector] += LOOP_SAFETY[loop.type] || 0;
  }
  for (const point of shuffle(candidates, rng)) {
    const sector = sectorIndex(point);
    if (sectorCounts[sector] >= 2 || loopStrength[sector] + (sectorCounts[sector] + 1) * 1.35 > 4.2) continue;
    if (modules.has(point.moduleId) || !farFrom(point, protectedPoints, 2.1) || !farFrom(point, picked, 5.2)) continue;
    if (picked.some((other) => (other.y === point.y && Math.abs(other.x - point.x) < 9) ||
      (other.x === point.x && Math.abs(other.y - point.y) < 9))) continue;
    picked.push({ ...point });
    sectorCounts[sector]++;
    modules.add(point.moduleId);
    if (picked.length === 12) break;
  }
  if (picked.length < 6) {
    for (const point of shuffle(candidates, rng)) {
      const sector = sectorIndex(point);
      if (sectorCounts[sector] >= 3 || modules.has(point.moduleId) || !farFrom(point, protectedPoints, 1.7) || !farFrom(point, picked, 3.8)) continue;
      picked.push({ ...point });
      sectorCounts[sector]++;
      modules.add(point.moduleId);
      if (picked.length >= 6) break;
    }
  }
  return picked;
}

function selectWindows(candidates, map, reachable, pallets, rng, loopTiles = []) {
  const palletWalls = new Set();
  for (const point of pallets) {
    if (point.dir === "v") {
      palletWalls.add(key(point.x, point.y - 1));
      palletWalls.add(key(point.x, point.y + 1));
    } else {
      palletWalls.add(key(point.x - 1, point.y));
      palletWalls.add(key(point.x + 1, point.y));
    }
  }
  const picked = [];
  const modules = new Set();
  const sectorCounts = Array(9).fill(0);
  const loopStrength = Array(9).fill(0);
  for (const loop of loopTiles) {
    const sector = sectorIndex({ x: loop.x + loop.w / 2, y: loop.y + loop.h / 2 });
    loopStrength[sector] += LOOP_SAFETY[loop.type] || 0;
  }
  for (const point of shuffle(candidates, rng)) {
    const sector = sectorIndex(point);
    const palletCount = pallets.filter((pallet) => sectorIndex(pallet) === sector).length;
    if (sectorCounts[sector] >= 2 || palletCount + sectorCounts[sector] >= 3 ||
        loopStrength[sector] + palletCount * 1.35 + sectorCounts[sector] + 1 > 4.2) continue;
    if (modules.has(point.moduleId) || palletWalls.has(key(point.x, point.y)) || !farFrom(point, picked, 8)) continue;
    if (point.axis === "h") {
      const west = key(point.x - 1, point.y), east = key(point.x + 1, point.y);
      if (map.tileAt(point.x - 1, point.y) !== 0 || map.tileAt(point.x + 1, point.y) !== 0 ||
          palletWalls.has(west) || palletWalls.has(east) ||
          !reachable.has(west) || !reachable.has(east)) continue;
    } else {
      const north = key(point.x, point.y - 1), south = key(point.x, point.y + 1);
      if (map.tileAt(point.x, point.y - 1) !== 0 || map.tileAt(point.x, point.y + 1) !== 0 ||
          palletWalls.has(north) || palletWalls.has(south) ||
          !reachable.has(north) || !reachable.has(south)) continue;
    }
    picked.push({ ...point });
    sectorCounts[sector]++;
    modules.add(point.moduleId);
    if (picked.length >= 8) break;
  }
  if (picked.length < 4) {
    for (const point of shuffle(candidates, rng)) {
      const sector = sectorIndex(point);
      const palletCount = pallets.filter((pallet) => sectorIndex(pallet) === sector).length;
      if (sectorCounts[sector] >= 3 || palletCount + sectorCounts[sector] >= 4 || modules.has(point.moduleId) || palletWalls.has(key(point.x, point.y)) || !farFrom(point, picked, 5)) continue;
      const crossing = point.axis === "h"
        ? [[point.x - 1, point.y], [point.x + 1, point.y]]
        : [[point.x, point.y - 1], [point.x, point.y + 1]];
      if (!crossing.every(([x, y]) => map.tileAt(x, y) === 0 && reachable.has(key(x, y)) && !palletWalls.has(key(x, y)))) continue;
      picked.push({ ...point });
      sectorCounts[sector]++;
      modules.add(point.moduleId);
      if (picked.length >= 4) break;
    }
  }
  return picked;
}

function randomizeObjects(base, mapRecord, seed) {
  const rng = seededRandom(seed);
  const layout = {
    ...base,
    wallRects: clonePoints(base.wallRects),
    gaps: clonePoints(base.gaps),
    loopTiles: clonePoints(base.loopTiles),
    mapSkeleton: base.mapSkeleton ? { ...base.mapSkeleton, modules: clonePoints(base.mapSkeleton.modules) } : null,
    survivorSpawns: clonePoints(base.survivorSpawns),
    killerSpawns: Object.fromEntries(Object.entries(base.killerSpawns).map(([type, point]) => [type, { ...point }])),
    crates: [],
    windows: [],
    pallets: [],
    generators: [],
    hooks: [],
    lockers: [],
    removalStations: [],
    gates: [
      { x: 0, y: 7 + Math.floor(rng() * (MAP_H - 16)), w: 1, h: 2, side: "left" },
      { x: MAP_W - 1, y: 7 + Math.floor(rng() * (MAP_H - 16)), w: 1, h: 2, side: "right" },
    ],
    mapSeed: seed,
    mapId: mapRecord.id,
    mapName: mapRecord.name,
    mapScore: mapRecord.score,
  };
  let structuralMap = buildMap({ ...layout, gates: [], windows: [] });
  let reachable = getSpawnReachableTiles(structuralMap, layout);
  const protectedPoints = [...layout.survivorSpawns, ...Object.values(layout.killerSpawns)];
  let floor = (base.generatorSpots || []).filter((point) =>
    reachable.has(key(point.x, point.y)) && farFrom(point, protectedPoints, 2)
  );

  layout.pallets = selectPallets(
    (base.palletSpots || []).filter((point) => reachable.has(key(point.x, point.y))),
    protectedPoints,
    rng,
    layout.loopTiles
  );
  if (layout.pallets.length < 6) layout.pallets = clonePoints(base.pallets);

  // The permanent catalogue is stored at half-resolution and expanded to
  // the live 112x84 grid. Rebuild the one-tile pallet supports lost in that
  // expansion so every pallet has an actual wall on both sides.
  const palletSupportWallKeys = new Set();
  const palletSupportPoints = [];
  for (const pallet of layout.pallets) {
    const supports = pallet.dir === "v"
      ? [[pallet.x, pallet.y - 1], [pallet.x, pallet.y + 1]]
      : [[pallet.x - 1, pallet.y], [pallet.x + 1, pallet.y]];
    for (const [x, y] of supports) {
      const supportKey = key(x, y);
      palletSupportWallKeys.add(supportKey);
      if (structuralMap.tileAt(x, y) === 0) {
        layout.wallRects.push({ x1: x, y1: y, x2: x, y2: y });
        palletSupportPoints.push({ x, y });
      }
    }
  }

  // Prepare possible openings in a temporary map first. Only the gaps
  // belonging to windows actually selected are committed to the live layout.
  structuralMap = buildMap({ ...layout, gates: [], windows: [] });
  reachable = getSpawnReachableTiles(structuralMap, layout);
  floor = (base.generatorSpots || []).filter((point) =>
    reachable.has(key(point.x, point.y)) && farFrom(point, protectedPoints, 2)
  );
  const preparedWindowSpots = [];
  const windowGapByPoint = new Map();
  const candidateWindowGaps = [];
  for (const point of shuffle(base.windowSpots || [], rng)) {
    if (structuralMap.tileAt(point.x, point.y) !== 1) continue;
    const crossing = point.axis === "h"
      ? [[point.x - 1, point.y], [point.x + 1, point.y]]
      : [[point.x, point.y - 1], [point.x, point.y + 1]];
    const blockers = crossing.filter(([x, y]) => structuralMap.tileAt(x, y) === 1);
    if (blockers.length > 1 || blockers.some(([x, y]) => palletSupportWallKeys.has(key(x, y)))) continue;
    const gap = blockers.length ? { x1: blockers[0][0], y1: blockers[0][1], x2: blockers[0][0], y2: blockers[0][1] } : null;
    if (gap) {
      candidateWindowGaps.push(gap);
      windowGapByPoint.set(key(point.x, point.y), gap);
    }
    preparedWindowSpots.push({ ...point });
    if (preparedWindowSpots.length >= 16) break;
  }
  const selectionLayout = { ...layout, gaps: [...layout.gaps, ...candidateWindowGaps] };
  const selectionMap = buildMap({ ...selectionLayout, gates: [], windows: [] });
  const selectionReachable = getSpawnReachableTiles(selectionMap, layout);
  layout.windows = selectWindows(
    preparedWindowSpots,
    selectionMap,
    selectionReachable,
    layout.pallets,
    rng,
    layout.loopTiles
  );
  const committedWindowGaps = new Map();
  for (const point of layout.windows) {
    const gap = windowGapByPoint.get(key(point.x, point.y));
    if (gap) committedWindowGaps.set(key(gap.x1, gap.y1), gap);
  }
  layout.gaps.push(...committedWindowGaps.values());
  structuralMap = buildMap({ ...layout, gates: [], windows: [] });
  reachable = getSpawnReachableTiles(structuralMap, layout);
  floor = (base.generatorSpots || []).filter((point) =>
    reachable.has(key(point.x, point.y)) && farFrom(point, protectedPoints, 2)
  );
  if (layout.windows.length < 4) {
    // Never restore the base-map window list blindly: randomized pallets may
    // use one of those window tiles as a required support wall.
    const palletSupportWalls = new Set();
    for (const pallet of layout.pallets) {
      if (pallet.dir === "v") {
        palletSupportWalls.add(key(pallet.x, pallet.y - 1));
        palletSupportWalls.add(key(pallet.x, pallet.y + 1));
      } else {
        palletSupportWalls.add(key(pallet.x - 1, pallet.y));
        palletSupportWalls.add(key(pallet.x + 1, pallet.y));
      }
    }
    const windowKeys = new Set(layout.windows.map((point) => key(point.x, point.y)));
    const fallbackWindows = [...(base.windowSpots || []), ...(base.windows || [])];
    const columns = Math.ceil(MAP_W / MODULE);
    // Expand the fallback pool from the actual map geometry. This avoids
    // dropping below four windows when every pre-authored socket conflicts
    // with a randomized pallet support wall.
    for (let y = 2; y < MAP_H - 2; y++) {
      for (let x = 2; x < MAP_W - 2; x++) {
        if (structuralMap.tileAt(x, y) !== 1) continue;
        const horizontal = structuralMap.tileAt(x - 1, y) === 0 && structuralMap.tileAt(x + 1, y) === 0 &&
          reachable.has(key(x - 1, y)) && reachable.has(key(x + 1, y));
        const vertical = structuralMap.tileAt(x, y - 1) === 0 && structuralMap.tileAt(x, y + 1) === 0 &&
          reachable.has(key(x, y - 1)) && reachable.has(key(x, y + 1));
        if (!horizontal && !vertical) continue;
        fallbackWindows.push({
          x, y, axis: horizontal ? "h" : "v",
          moduleId: Math.floor(y / MODULE) * columns + Math.floor(x / MODULE)
        });
      }
    }
    const tryAddWindow = (point, minGap) => {
      const pointKey = key(point.x, point.y);
      if (windowKeys.has(pointKey) || palletSupportWalls.has(pointKey) ||
          structuralMap.tileAt(point.x, point.y) !== 1) return false;
      const crossing = point.axis === "h"
        ? [[point.x - 1, point.y], [point.x + 1, point.y]]
        : [[point.x, point.y - 1], [point.x, point.y + 1]];
      if (!crossing.every(([x, y]) => structuralMap.tileAt(x, y) === 0 && reachable.has(key(x, y)) && !palletSupportWalls.has(key(x, y)))) return false;
      if (!farFrom(point, layout.windows, minGap)) return false;
      layout.windows.push({ ...point });
      windowKeys.add(pointKey);
      return true;
    };
    for (const point of shuffle(fallbackWindows, rng)) {
      if (layout.windows.length >= 4) break;
      tryAddWindow(point, 2.5);
    }
    // Last-resort valid placements relax spacing only; wall support, floor
    // crossings, reachability, and pallet clearance remain hard requirements.
    if (layout.windows.length < 4) {
      for (const point of shuffle(fallbackWindows, rng)) {
        if (layout.windows.length >= 4) break;
        tryAddWindow(point, 1.1);
      }
    }
  }

  const occupied = [...protectedPoints, ...layout.pallets, ...layout.windows, ...palletSupportPoints];
  let generators = chooseDistributed(7, floor.filter((point) => farFrom(point, occupied, 2.2)), [], 4.5, rng);
  if (generators.length < 7) {
    for (const point of shuffle(floor, rng)) {
      if (farFrom(point, occupied.concat(generators), 2.2) && farFrom(point, generators, 3.2)) generators.push(point);
      if (generators.length >= 7) break;
    }
  }
  layout.generators = generators.length >= 7 ? generators.slice(0, 7) : clonePoints(base.generators);

  const hookPool = floor.filter((point) => farFrom(point, [...occupied, ...layout.generators], 1.8));
  let hooks = chooseDistributed(9, hookPool, [], 3.0, rng);
  if (hooks.length < 9) hooks = chooseDistributed(9, floor.filter((point) => farFrom(point, layout.generators, 1.7)), [], 2.4, rng);
  layout.hooks = hooks.length >= 9 ? hooks.slice(0, 9) : clonePoints(base.hooks);

  const objectiveOccupied = [...occupied, ...layout.generators, ...layout.hooks];
  const lockerPool = floor.filter((point) => farFrom(point, objectiveOccupied, 1.8));
  const lockers = chooseDistributed(4, lockerPool, [], 3.0, rng);
  layout.lockers = lockers.length >= 4 ? lockers.slice(0, 4) : clonePoints(base.lockers);

  const stationPool = floor.filter((point) => farFrom(point, [...objectiveOccupied, ...layout.lockers], 1.8));
  const stations = chooseDistributed(4, stationPool, [], 3.0, rng);
  layout.removalStations = stations.length >= 4 ? stations.slice(0, 4) : clonePoints(base.removalStations);
  layout.spawnConnectivity = protectedPoints.every((point) => reachable.has(key(point.x, point.y)));
  layout.placementSockets = {
    pallets: clonePoints(base.palletSpots || []).map((point) => ({ ...point, kind: "pallet" })),
    windows: clonePoints(base.windowSpots || []).map((point) => ({ ...point, kind: "window" })),
    generators: clonePoints(base.generatorSpots || []).map((point) => ({ ...point, kind: "generator" })),
    hooks: clonePoints(base.hookSpots || []).map((point) => ({ ...point, kind: "hook" })),
  };
  layout.chaseBudget = scoreChaseResourceBudget(layout);
  layout.mapMetrics = { ...mapRecord.metrics, ...layout.chaseBudget,
    chaseBudgetScore: layout.chaseBudget.balanceScore,
    chaseResourceSectorCoverage: layout.chaseBudget.coveredSectors,
    overloadedChaseSectors: layout.chaseBudget.overloadedSectors,
    underServedChaseSectors: layout.chaseBudget.underServedSectors,
  };
  return layout;
}

export function getPermanentMapCatalog() {
  return getPermanentMaps().map(({ id, name, score, metrics, layout }) => ({
    id, name, score, metrics, seed: layout.mapSeed,
    skeleton: {
      columns: layout.mapSkeleton?.columns || 0,
      rows: layout.mapSkeleton?.rows || 0,
      modules: (layout.mapSkeleton?.modules || []).map((module) => ({ ...module })),
    },
    socketCounts: {
      pallets: layout.palletSpots?.length || 0,
      windows: layout.windowSpots?.length || 0,
      generators: layout.generatorSpots?.length || 0,
      hooks: layout.hookSpots?.length || 0,
    },
  }));
}


export async function generateArenaLayoutAsync() {
  const maps = getPermanentMaps();
  const mapRecord = maps[Math.floor(Math.random() * maps.length)];
  return randomizeObjects(mapRecord.layout, mapRecord, Math.floor(Math.random() * 0xffffffff));
}

export function generateArenaLayout() {
  const maps = getPermanentMaps();
  const mapRecord = maps[Math.floor(Math.random() * maps.length)];
  const seed = Math.floor(Math.random() * 0xffffffff);
  return randomizeObjects(mapRecord.layout, mapRecord, seed);
}
