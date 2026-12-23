// Constraint-based arena assembly using the MIT-licensed wavefunctioncollapse package.
// Each 7x7 macro-tile has an open perimeter, so neighboring loops always connect
// through walkable lanes. Internal wall patterns are authored to avoid sealed rooms.
import WFC from "wavefunctioncollapse";
import { MAP_DEF, MAP_W, MAP_H, TILE } from "./config";
import { buildMap } from "./navigation";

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

export function generateArenaLayout() {
  const seed = Math.floor(Math.random() * 0xffffffff);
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
  const pallets = [];
  const usedPalletModules = new Set();
  for (const point of shuffle(palletCandidates, rng)) {
    if (usedPalletModules.has(point.moduleId)) continue;
    if (!farFrom(point, protectedPoints, 2.1) || !farFrom(point, pallets, 5.2)) continue;
    if (pallets.some((other) =>
      (Math.abs(other.y - point.y) < 1 && Math.abs(other.x - point.x) < 9) ||
      (Math.abs(other.x - point.x) < 1 && Math.abs(other.y - point.y) < 9)
    )) continue;
    pallets.push(point);
    usedPalletModules.add(point.moduleId);
    if (pallets.length >= 12) break;
  }
  if (pallets.length < 6) {
    for (const point of shuffle(palletCandidates, rng)) {
      if (usedPalletModules.has(point.moduleId) || !farFrom(point, protectedPoints, 1.7) || !farFrom(point, pallets, 3.8)) continue;
      pallets.push(point);
      usedPalletModules.add(point.moduleId);
      if (pallets.length >= 6) break;
    }
  }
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
  const windows = [];
  const usedWindowModules = new Set();
  for (const point of shuffle(windowCandidates, rng)) {
    if (usedWindowModules.has(point.moduleId) || !farFrom(point, windows, 8)) continue;
    windows.push(point);
    usedWindowModules.add(point.moduleId);
    if (windows.length >= 8) break;
  }
  if (windows.length < 4) {
    for (const point of shuffle(windowCandidates, rng)) {
      if (usedWindowModules.has(point.moduleId) || !farFrom(point, windows, 5)) continue;
      windows.push(point);
      usedWindowModules.add(point.moduleId);
      if (windows.length >= 4) break;
    }
  }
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
  return layout;
}
