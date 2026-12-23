// Grid construction, collision, line-of-sight and A* navigation
import { MAP_DEF, MAP_W, MAP_H, TILE, WORLD_W, WORLD_H } from "./config";

export const T_FLOOR = 0;
export const T_WALL = 1;
export const T_WINDOW = 2;
export const T_CRATE = 3;
export const T_GATE = 4;

export function tileCenter(tx, ty) {
  return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 };
}

export function worldToTile(x, y) {
  return { tx: Math.floor(x / TILE), ty: Math.floor(y / TILE) };
}

function inRects(rects, tx, ty) {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (tx >= r.x1 && tx <= r.x2 && ty >= r.y1 && ty <= r.y2) return true;
  }
  return false;
}

export function buildMap(layout = MAP_DEF) {
  const grid = new Uint8Array(MAP_W * MAP_H);
  const idx = (tx, ty) => ty * MAP_W + tx;

  // border walls
  for (let x = 0; x < MAP_W; x++) {
    grid[idx(x, 0)] = T_WALL;
    grid[idx(x, MAP_H - 1)] = T_WALL;
  }
  for (let y = 0; y < MAP_H; y++) {
    grid[idx(0, y)] = T_WALL;
    grid[idx(MAP_W - 1, y)] = T_WALL;
  }

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (inRects(layout.wallRects, x, y) && !inRects(layout.gaps, x, y)) {
        grid[idx(x, y)] = T_WALL;
      }
    }
  }
  const windowAxes = new Map();
  for (const w of layout.windows) { grid[idx(w.x, w.y)] = T_WINDOW; windowAxes.set(idx(w.x, w.y), w.axis || "h"); }
  for (const c of layout.crates) {
    // crates never overwrite floor objects incorrectly; they are obstacles
    grid[idx(c.x, c.y)] = T_CRATE;
  }
  for (const g of layout.gates) {
    for (let yy = g.y; yy < g.y + g.h; yy++) {
      for (let xx = g.x; xx < g.x + g.w; xx++) grid[idx(xx, yy)] = T_GATE;
    }
  }

  const map = {
    grid,
    width: MAP_W,
    height: MAP_H,
    gateTiles: layout.gates.map((g) => ({ ...g })),
    windowAxisAt(tx, ty) { return windowAxes.get(idx(tx, ty)) || "h"; },
    // helper methods
    tileAt(tx, ty) {
      if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return T_WALL;
      return grid[idx(tx, ty)];
    },
    tileAtWorld(x, y) {
      return map.tileAt(Math.floor(x / TILE), Math.floor(y / TILE));
    },
    isBlockedTile(tx, ty, opts) {
      if (opts && opts.extraBlocked && opts.extraBlocked.has(ty * MAP_W + tx)) return true;
      const t = map.tileAt(tx, ty);
      if (t === T_FLOOR) return false;
      if (t === T_GATE) {
        const g = map.gateTiles.find((gg) => tx >= gg.x && tx < gg.x + gg.w && ty >= gg.y && ty < gg.y + gg.h);
        if (g && opts && opts.openGates && opts.openGates[g.side]) return false;
        return true;
      }
      if (t === T_WINDOW) return !(opts && opts.allowWindows);
      return true;
    },
    // solid for movement (walls, crates, closed gates, windows)
    isSolidAt(x, y, opts) {
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      return map.isBlockedTile(tx, ty, opts);
    },
  };
  return map;
}

// Circle vs grid collision: resolve position out of solid tiles
export function resolveCollision(map, x, y, radius, opts) {
  let px = x;
  let py = y;
  const minTx = Math.floor((px - radius) / TILE);
  const maxTx = Math.floor((px + radius) / TILE);
  const minTy = Math.floor((py - radius) / TILE);
  const maxTy = Math.floor((py + radius) / TILE);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!map.isBlockedTile(tx, ty, opts)) continue;
      const rx = tx * TILE;
      const ry = ty * TILE;
      const nx = Math.max(rx, Math.min(px, rx + TILE));
      const ny = Math.max(ry, Math.min(py, ry + TILE));
      let dx = px - nx;
      let dy = py - ny;
      const d2 = dx * dx + dy * dy;
      if (d2 < radius * radius) {
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const push = radius - d;
          px += (dx / d) * push;
          py += (dy / d) * push;
        } else {
          // center inside solid tile: push toward nearest tile edge
          const cx = rx + TILE / 2;
          const cy = ry + TILE / 2;
          if (Math.abs(px - cx) > Math.abs(py - cy)) {
            px = px < cx ? rx - radius : rx + TILE + radius;
          } else {
            py = py < cy ? ry - radius : ry + TILE + radius;
          }
        }
      }
    }
  }
  return { x: Math.max(radius, Math.min(WORLD_W - radius, px)), y: Math.max(radius, Math.min(WORLD_H - radius, py)) };
}

export function clampWorld(x, y, radius) {
  return {
    x: Math.max(radius, Math.min(WORLD_W - radius, x)),
    y: Math.max(radius, Math.min(WORLD_H - radius, y)),
  };
}

// Grid DDA line of sight. Ignores windows (can see through glass) and crates block sight.
export function hasLOS(map, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return true;
  const steps = Math.ceil(dist / (TILE * 0.4));
  const sx = dx / steps;
  const sy = dy / steps;
  let x = x1;
  let y = y1;
  for (let i = 0; i < steps; i++) {
    x += sx;
    y += sy;
    const t = map.tileAtWorld(x, y);
    if (t === T_WALL || t === T_CRATE) return false;
  }
  return true;
}

// ---- A* pathfinding ----
const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [1, -1, 1.414],
  [-1, 1, 1.414],
  [-1, -1, 1.414],
];

const gScore = new Float32Array(MAP_W * MAP_H);
const fScore = new Float32Array(MAP_W * MAP_H);
const cameFrom = new Int32Array(MAP_W * MAP_H);
const closed = new Uint8Array(MAP_W * MAP_H);
const open = new Int32Array(MAP_W * MAP_H + 8);
const inOpen = new Uint8Array(MAP_W * MAP_H);

function nearestFreeTile(map, tx, ty, opts) {
  if (!map.isBlockedTile(tx, ty, opts)) return { tx, ty };
  for (let r = 1; r <= 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 1 || ny < 1 || nx >= MAP_W - 1 || ny >= MAP_H - 1) continue;
        if (!map.isBlockedTile(nx, ny, opts)) return { tx: nx, ty: ny };
      }
    }
  }
  return { tx, ty };
}

// Returns array of world-space points [{x,y}...] from start to goal (excluding start tile center if already there)
export function findPath(map, sx, sy, gx, gy, opts) {
  const start = nearestFreeTile(map, Math.floor(sx / TILE), Math.floor(sy / TILE), opts);
  const goal = nearestFreeTile(map, Math.floor(gx / TILE), Math.floor(gy / TILE), opts);
  const startI = start.ty * MAP_W + start.tx;
  const goalI = goal.ty * MAP_W + goal.tx;
  if (startI === goalI) return [{ x: gx, y: gy }];

  gScore.fill(Infinity);
  fScore.fill(Infinity);
  cameFrom.fill(-1);
  closed.fill(0);
  inOpen.fill(0);
  let openCount = 0;
  gScore[startI] = 0;
  fScore[startI] = heuristic(start.tx, start.ty, goal.tx, goal.ty);
  open[openCount++] = startI;
  inOpen[startI] = 1;

  let found = false;
  let guard = 0;
  while (openCount > 0 && guard++ < 4000) {
    // pick lowest fScore (linear scan is fine on this small grid)
    let bestIdx = 0;
    let bestF = fScore[open[0]];
    for (let i = 1; i < openCount; i++) {
      const f = fScore[open[i]];
      if (f < bestF) {
        bestF = f;
        bestIdx = i;
      }
    }
    const current = open[bestIdx];
    open[bestIdx] = open[openCount - 1];
    openCount--;
    inOpen[current] = 0;
    if (current === goalI) {
      found = true;
      break;
    }
    closed[current] = 1;
    const cx = current % MAP_W;
    const cy = (current - cx) / MAP_W;
    for (let d = 0; d < 8; d++) {
      const dir = DIRS[d];
      const nx = cx + dir[0];
      const ny = cy + dir[1];
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      if (map.isBlockedTile(nx, ny, opts)) continue;
      if (dir[2] > 1) {
        // prevent corner cutting
        if (map.isBlockedTile(cx + dir[0], cy, opts) || map.isBlockedTile(cx, cy + dir[1], opts)) continue;
      }
      const ni = ny * MAP_W + nx;
      if (closed[ni]) continue;
      const tentative = gScore[current] + dir[2];
      if (tentative < gScore[ni]) {
        cameFrom[ni] = current;
        gScore[ni] = tentative;
        fScore[ni] = tentative + heuristic(nx, ny, goal.tx, goal.ty);
        if (!inOpen[ni]) {
          if (openCount < open.length) {
            open[openCount++] = ni;
            inOpen[ni] = 1;
          }
        }
      }
    }
  }
  if (!found) return [];

  const tiles = [];
  let cur = goalI;
  let safety = 0;
  while (cur !== -1 && cur !== startI && safety++ < 2000) {
    tiles.push(cur);
    cur = cameFrom[cur];
  }
  tiles.reverse();
  const pts = tiles.map((i) => {
    const tx = i % MAP_W;
    const ty = (i - tx) / MAP_W;
    return tileCenter(tx, ty);
  });
  if (pts.length > 0) pts[pts.length - 1] = { x: gx, y: gy };

  // string-pull smoothing using LOS
  const smoothed = [];
  let anchorX = sx;
  let anchorY = sy;
  let i = 0;
  while (i < pts.length) {
    let far = i;
    for (let j = Math.min(pts.length - 1, i + 10); j > i; j--) {
      if (pathClear(map, anchorX, anchorY, pts[j].x, pts[j].y, opts)) {
        far = j;
        break;
      }
    }
    smoothed.push(pts[far]);
    anchorX = pts[far].x;
    anchorY = pts[far].y;
    i = far + 1;
  }
  return smoothed;
}

export function pathClear(map, x1, y1, x2, y2, opts) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.ceil(dist / (TILE * 0.35));
  if (steps === 0) return true;
  const sx = (x2 - x1) / steps;
  const sy = (y2 - y1) / steps;
  const pad = 12;
  let x = x1;
  let y = y1;
  for (let i = 0; i <= steps; i++) {
    if (map.isSolidAt(x + pad, y, opts)) return false;
    if (map.isSolidAt(x - pad, y, opts)) return false;
    if (map.isSolidAt(x, y + pad, opts)) return false;
    if (map.isSolidAt(x, y - pad, opts)) return false;
    x += sx;
    y += sy;
  }
  return true;
}

function heuristic(x1, y1, x2, y2) {
  const dx = Math.abs(x1 - x2);
  const dy = Math.abs(y1 - y2);
  return dx + dy + (1.414 - 2) * Math.min(dx, dy);
}

// Path follower: returns next waypoint and advances index when close
export function followPath(entity, speed, dt, map, opts) {
  const path = entity.path;
  if (!path || path.length === 0) return { x: 0, y: 0, arrived: true };
  let idx = entity.pathIndex || 0;
  if (idx >= path.length) {
    entity.pathIndex = path.length;
    return { x: 0, y: 0, arrived: true };
  }
  let wp = path[idx];
  let dx = wp.x - entity.x;
  let dy = wp.y - entity.y;
  let d = Math.hypot(dx, dy);
  const step = speed * dt;
  // advance past reached waypoints
  while (d <= Math.max(step * 1.5, 6) && idx < path.length - 1) {
    idx++;
    wp = path[idx];
    dx = wp.x - entity.x;
    dy = wp.y - entity.y;
    d = Math.hypot(dx, dy);
  }
  entity.pathIndex = idx;
  if (idx === path.length - 1 && d <= Math.max(step * 1.5, 8)) {
    return { x: 0, y: 0, arrived: true };
  }
  const vx = (dx / (d || 1)) * speed;
  const vy = (dy / (d || 1)) * speed;
  return { x: vx, y: vy, arrived: false, dirX: dx, dirY: dy };
}

export function setPath(entity, map, x, y, opts) {
  entity.path = findPath(map, entity.x, entity.y, x, y, opts);
  entity.pathIndex = 0;
  entity.pathTarget = { x, y };
}

export function randomFloorNear(map, cx, cy, radiusTiles, opts) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const tx = Math.round(cx + (Math.random() * 2 - 1) * radiusTiles);
    const ty = Math.round(cy + (Math.random() * 2 - 1) * radiusTiles);
    if (tx < 1 || ty < 1 || tx >= MAP_W - 1 || ty >= MAP_H - 1) continue;
    if (!map.isBlockedTile(tx, ty, opts)) return tileCenter(tx, ty);
  }
  return tileCenter(Math.round(cx), Math.round(cy));
}