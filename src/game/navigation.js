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

// ---- Binary-heap A* pathfinding ----
const DIRS = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
function heuristic(x1,y1,x2,y2){const dx=Math.abs(x1-x2),dy=Math.abs(y1-y2);return Math.max(dx,dy)+(Math.SQRT2-1)*Math.min(dx,dy);}
class MinHeap {
  constructor(){this.a=[];}
  push(v){const a=this.a;a.push(v);let i=a.length-1;while(i>0){const p=(i-1)>>1;if(a[p].f<=v.f)break;a[i]=a[p];i=p;}a[i]=v;}
  pop(){const a=this.a;if(!a.length)return null;const root=a[0],last=a.pop();if(a.length){let i=0;while(true){const l=i*2+1,r=l+1;if(l>=a.length)break;const c=r<a.length&&a[r].f<a[l].f?r:l;if(a[c].f>=last.f)break;a[i]=a[c];i=c;}a[i]=last;}return root;}
  get size(){return this.a.length;}
}
function nearestFreeTile(map,tx,ty,opts){
  if(!map.isBlockedTile(tx,ty,opts))return {tx,ty};
  const queue=[{x:tx,y:ty}],seen=new Uint8Array(MAP_W*MAP_H),idx=(x,y)=>y*MAP_W+x;
  if(tx<1||ty<1||tx>=MAP_W-1||ty>=MAP_H-1)return null;seen[idx(tx,ty)]=1;
  for(let h=0;h<queue.length;h++){const p=queue[h];if(Math.max(Math.abs(p.x-tx),Math.abs(p.y-ty))>8)continue;
    for(const [dx,dy] of [[0,-1],[1,0],[0,1],[-1,0],[-1,-1],[1,-1],[-1,1],[1,1]]){const x=p.x+dx,y=p.y+dy;if(x<1||y<1||x>=MAP_W-1||y>=MAP_H-1)continue;const id=idx(x,y);if(seen[id])continue;seen[id]=1;if(!map.isBlockedTile(x,y,opts))return {tx:x,ty:y};queue.push({x,y});}}
  return null;
}
export function findPath(map,sx,sy,gx,gy,opts){
  const start=nearestFreeTile(map,Math.floor(sx/TILE),Math.floor(sy/TILE),opts),goal=nearestFreeTile(map,Math.floor(gx/TILE),Math.floor(gy/TILE),opts);
  if(!start||!goal)return [];
  const startI=start.ty*MAP_W+start.tx,goalI=goal.ty*MAP_W+goal.tx,total=MAP_W*MAP_H;
  if(startI===goalI)return pathClear(map,sx,sy,gx,gy,opts)?[{x:gx,y:gy}]:[];
  const g=new Float32Array(total);g.fill(Infinity);const parent=new Int32Array(total);parent.fill(-1);const closed=new Uint8Array(total),open=new MinHeap();
  g[startI]=0;open.push({id:startI,x:start.tx,y:start.ty,f:heuristic(start.tx,start.ty,goal.tx,goal.ty)});
  let found=false,guard=0;
  while(open.size&&guard++<total*4){const cur=open.pop();if(closed[cur.id])continue;if(cur.id===goalI){found=true;break;}closed[cur.id]=1;
    for(const [dx,dy,cost] of DIRS){const x=cur.x+dx,y=cur.y+dy;if(x<1||y<1||x>=MAP_W-1||y>=MAP_H-1||map.isBlockedTile(x,y,opts))continue;
      if(dx&&dy&&(map.isBlockedTile(cur.x+dx,cur.y,opts)||map.isBlockedTile(cur.x,cur.y+dy,opts)))continue;
      const id=y*MAP_W+x;if(closed[id])continue;const ng=g[cur.id]+cost;if(ng>=g[id])continue;g[id]=ng;parent[id]=cur.id;open.push({id,x,y,f:ng+heuristic(x,y,goal.tx,goal.ty)});}}
  if(!found)return [];
  const pts=[];let cur=goalI,safety=0;while(cur!==startI&&cur>=0&&safety++<total){const x=cur%MAP_W,y=(cur-x)/MAP_W;pts.push(tileCenter(x,y));cur=parent[cur];}if(cur!==startI)return [];pts.reverse();if(!pts.length)return [];
  const last=pts[pts.length-1];if(pathClear(map,last.x,last.y,gx,gy,opts))pts[pts.length-1]={x:gx,y:gy};
  const smooth=[];let ax=sx,ay=sy,i=0;while(i<pts.length){let far=i;for(let j=pts.length-1;j>i;j--){if(pathClear(map,ax,ay,pts[j].x,pts[j].y,opts)){far=j;break;}}smooth.push(pts[far]);ax=pts[far].x;ay=pts[far].y;i=far+1;}return smooth;
}

export function pathClear(map,x1,y1,x2,y2,opts){
  const dx=x2-x1,dy=y2-y1,d=Math.hypot(dx,dy),steps=Math.max(1,Math.ceil(d/6)),r=opts?.radius||11;
  const offsets=[[0,0],[r,0],[-r,0],[0,r],[0,-r],[r*.707,r*.707],[r*.707,-r*.707],[-r*.707,r*.707],[-r*.707,-r*.707]];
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