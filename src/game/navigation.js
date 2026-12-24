// Grid construction, collision, line-of-sight and A* navigation
import { MAP_DEF, MAP_W, MAP_H, TILE, WORLD_W, WORLD_H } from "./config";
import PF from "pathfinding";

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

// ---- PathFinding.js A* with agent-clearance inflation ----
const clearanceOffsetCache = new Map();
function clearanceOffsets(radius) {
  const key = Math.max(0, radius || 0);
  if (clearanceOffsetCache.has(key)) return clearanceOffsetCache.get(key);
  const offsets = [[0, 0]];
  for (let i = 0; i < 16; i++) {
    const angle = (Math.PI * 2 * i) / 16;
    offsets.push([Math.cos(angle) * key, Math.sin(angle) * key]);
  }
  clearanceOffsetCache.set(key, offsets);
  return offsets;
}
const walkabilityCache = new WeakMap();
const noPathOptions = {};
function buildWalkabilityGrid(map, opts) {
  const radius = Math.max(0, opts?.radius ?? 11);
  const cacheKey = opts && typeof opts === "object" ? opts : noPathOptions;
  let byOptions = walkabilityCache.get(map);
  if (!byOptions) { byOptions = new WeakMap(); walkabilityCache.set(map, byOptions); }
  const cached = byOptions.get(cacheKey);
  if (cached && cached.radius === radius) return cached.matrix;
  const offsets = clearanceOffsets(radius);
  const matrix = [];
  for (let y=0;y<MAP_H;y++) {
    const row=[];
    for (let x=0;x<MAP_W;x++) {
      const center=tileCenter(x,y);
      row.push(offsets.some(([ox,oy])=>map.isSolidAt(center.x+ox,center.y+oy,opts))?1:0);
    }
    matrix.push(row);
  }
  byOptions.set(cacheKey, { radius, matrix });
  return matrix;
}
function nearestWalkable(matrix, tx, ty) {
  const h=matrix.length,w=matrix[0]?.length||0;
  if(tx<1||ty<1||tx>=w-1||ty>=h-1)return null;
  const queue=[{x:tx,y:ty}],seen=new Uint8Array(w*h),idx=(x,y)=>y*w+x;
  seen[idx(tx,ty)]=1;
  const dirs=[[0,-1],[1,0],[0,1],[-1,0],[-1,-1],[1,-1],[-1,1],[1,1]];
  for(let head=0;head<queue.length;head++){
    const p=queue[head];
    if(matrix[p.y][p.x]===0)return {tx:p.x,ty:p.y};
    for(const [dx,dy] of dirs){
      const x=p.x+dx,y=p.y+dy;
      if(x<1||y<1||x>=w-1||y>=h-1)continue;
      const id=idx(x,y);if(seen[id])continue;seen[id]=1;queue.push({x,y});
    }
  }
  return null;
}
export function findPath(map,sx,sy,gx,gy,opts) {
  const matrix=buildWalkabilityGrid(map,opts);
  const start=nearestWalkable(matrix,Math.floor(sx/TILE),Math.floor(sy/TILE));
  const goal=nearestWalkable(matrix,Math.floor(gx/TILE),Math.floor(gy/TILE));
  if(!start||!goal)return [];
  if(start.tx===goal.tx&&start.ty===goal.ty)return pathClear(map,sx,sy,gx,gy,opts)?[{x:gx,y:gy}]:[];
  const grid=new PF.Grid(matrix);
  const finder=new PF.AStarFinder({allowDiagonal:true,dontCrossCorners:true,heuristic:PF.Heuristic.octile,weight:1});
  const raw=finder.findPath(start.tx,start.ty,goal.tx,goal.ty,grid);
  if(!raw||raw.length<2)return [];
  const points=raw.slice(1).map(([x,y])=>tileCenter(x,y));
  const last=points[points.length-1];
  if(pathClear(map,last.x,last.y,gx,gy,opts))points[points.length-1]={x:gx,y:gy};
  const smooth=[];let ax=sx,ay=sy,index=0;
  while(index<points.length){
    let farthest=index;
    for(let candidate=points.length-1;candidate>index;candidate--){
      if(pathClear(map,ax,ay,points[candidate].x,points[candidate].y,opts)){farthest=candidate;break;}
    }
    smooth.push(points[farthest]);ax=points[farthest].x;ay=points[farthest].y;index=farthest+1;
  }
  return smooth;
}

export function pathClear(map,x1,y1,x2,y2,opts){
  const dx=x2-x1,dy=y2-y1,d=Math.hypot(dx,dy),steps=Math.max(1,Math.ceil(d/9)),r=opts?.radius||11;
  const offsets=clearanceOffsets(r);
  for(let i=0;i<=steps;i++){const x=x1+dx*i/steps,y=y1+dy*i/steps;for(const [ox,oy] of offsets)if(map.isSolidAt(x+ox,y+oy,opts))return false;}return true;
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
  const watch = entity.pathWatch;
  if (!watch || watch.path !== path || watch.index !== idx) {
    entity.pathWatch = { path, index: idx, x: entity.x, y: entity.y, elapsed: 0 };
  } else {
    watch.elapsed += dt;
    if (watch.elapsed >= 0.65) {
      const progress = Math.hypot(entity.x - watch.x, entity.y - watch.y);
      if (progress < 2.5 && d > 20) {
        entity.pathStuck = true;
        entity.path = null;
        entity.pathWatch = null;
        return { x: 0, y: 0, arrived: false, stuck: true };
      }
      watch.x = entity.x;
      watch.y = entity.y;
      watch.elapsed = 0;
    }
  }
  entity.pathStuck = false;
  const vx = (dx / (d || 1)) * speed;
  const vy = (dy / (d || 1)) * speed;
  return { x: vx, y: vy, arrived: false, dirX: dx, dirY: dy };
}

export function setPath(entity, map, x, y, opts) {
  entity.path = findPath(map, entity.x, entity.y, x, y, opts);
  entity.pathIndex = 0;
  entity.pathTarget = { x, y };
  entity.pathFailed = !entity.path.length;
  entity.pathWatch = null;
  entity.pathStuck = false;
  return entity.path.length > 0;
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