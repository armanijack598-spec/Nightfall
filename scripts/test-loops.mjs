import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "vite";

globalThis.navigator ||= { userAgent: "Nightfall loop laboratory" };
const vite = await createServer({ configFile: "./vite.config.js", server: { middlewareMode: true }, appType: "custom" });
const [{ getLoopTestCatalog, getAuthoredMapCatalog, createArenaLayout, measureResourceBypass, CHASE_BYPASS_LIMIT }, config] = await Promise.all([
  vite.ssrLoadModule("/src/game/authoredMaps.js"),
  vite.ssrLoadModule("/src/game/config.js"),
]);
const catalog = getLoopTestCatalog();
const { TILE, SURVIVOR_BASE, KILLERS } = config;
const {buildMap}=await vite.ssrLoadModule("/src/game/navigation.js");
const STANDARD_KILLER_SPEED = (KILLERS.stalker.speed + KILLERS.trapper.speed + KILLERS.infector.speed) / 3;
const STANDARD_ATTACK_RANGE = Object.values(KILLERS).reduce((sum,k)=>sum+k.attackRange,0)/Object.keys(KILLERS).length;
const STANDARD_ATTACK_ARC = Object.values(KILLERS).reduce((sum,k)=>sum+k.attackArc,0)/Object.keys(KILLERS).length;
const STANDARD_ATTACK_WINDUP = Object.values(KILLERS).reduce((sum,k)=>sum+k.attackWindup,0)/Object.keys(KILLERS).length;
const STANDARD_ATTACK_REACH = STANDARD_ATTACK_RANGE + SURVIVOR_BASE.radius + 16;
const REFERENCE_OPEN_CHASE_SECONDS = (TILE * 8 - STANDARD_ATTACK_REACH) / Math.max(1, STANDARD_KILLER_SPEED - SURVIVOR_BASE.runSpeed);
const RATING_THRESHOLDS = [0.2,0.33,0.52,0.7].map(ratio=>REFERENCE_OPEN_CHASE_SECONDS*ratio);
const PAD = 6, DT = 0.1, MAX_CHASE_SECONDS = 60;
const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
const key=(x,y)=>`${x},${y}`;
// Rating bands are calibrated to an 8-tile open-ground chase using configured game speeds and attack reach.
const rating = seconds => seconds <= RATING_THRESHOLDS[0] ? 1 : seconds <= RATING_THRESHOLDS[1] ? 2 : seconds <= RATING_THRESHOLDS[2] ? 3 : seconds <= RATING_THRESHOLDS[3] ? 4 : 5;
const escapeScore = seconds => 6-rating(seconds);
function bounds(loop) {
 const xs=loop.wallRects.flatMap(r=>[r.x1,r.x2]),ys=loop.wallRects.flatMap(r=>[r.y1,r.y2]);
 return {minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)};
}
function rotateCells(loop,turns) {
 const b=bounds(loop),width=b.maxX-b.minX+1,height=b.maxY-b.minY+1;
 let cells=[];
 for(const r of loop.wallRects)for(let y=r.y1;y<=r.y2;y++)for(let x=r.x1;x<=r.x2;x++)cells.push([x-b.minX,y-b.minY]);
 let w=width,h=height;
 for(let t=0;t<turns;t++){cells=cells.map(([x,y])=>[h-1-y,x]);[w,h]=[h,w];}
 const ox=PAD,oy=PAD;
 const wall=new Set(cells.map(([x,y])=>key(x+ox,y+oy)));
 const points={
  north:{x:ox+Math.floor(w/2),y:oy-2,label:"N"},
  east:{x:ox+w+1,y:oy+Math.floor(h/2),label:"E"},
  south:{x:ox+Math.floor(w/2),y:oy+h+1,label:"S"},
  west:{x:ox-2,y:oy+Math.floor(h/2),label:"W"},
 };
 const pallet=loop.pallet?transformResource(loop.pallet,b,turns,w,h):null;
 const window=loop.window?transformResource(loop.window,b,turns,w,h):null;
 return {wall,w:w+PAD*2,h:h+PAD*2,shapeW:w,shapeH:h,width:w+PAD*2,height:h+PAD*2,points,pallet,window};
}
function transformResource(p,b,turns,w,h){
 let x=p.x-b.minX,y=p.y-b.minY,ww=b.maxX-b.minX+1,hh=b.maxY-b.minY+1;
 for(let t=0;t<turns;t++){[x,y]=[hh-1-y,x];[ww,hh]=[hh,ww];}
 return {...p,x:x+PAD,y:y+PAD,...(p.dir?{dir:turns%2?p.dir==="v"?"h":"v":p.dir}:{}),...(p.axis?{axis:turns%2?p.axis==="h"?"v":"h":p.axis}:{})};
}
function neighbors(grid,x,y){
 const out=[];
 for(const [dx,dy] of dirs){const nx=x+dx,ny=y+dy;if(nx<1||ny<1||nx>=grid.w-1||ny>=grid.h-1||grid.wall.has(key(nx,ny)))continue;
  if(dx&&dy&&(grid.wall.has(key(x+dx,y))||grid.wall.has(key(x,y+dy))))continue;
  out.push({x:nx,y:ny});
 }
 return out;
}
// Cache one reverse search per goal tile rather than doing a fresh BFS on
// every pursuit tick. The isolated arena is static for each orientation.
function shortest(grid,start,goal,withPath=false){
 const w=grid.w,n=w*grid.h,from=start.y*w+start.x,to=goal.y*w+goal.x;
 if(!grid.routeCache)grid.routeCache=new Map();
 let field=grid.routeCache.get(to);
 if(!field){
  const next=new Int16Array(n).fill(-1),distance=new Int16Array(n).fill(-1),q=[to];
  next[to]=to;distance[to]=0;
  for(let i=0;i<q.length;i++){
   const k=q[i],x=k%w,y=Math.floor(k/w);
   for(const p of neighbors(grid,x,y)){
    const j=p.y*w+p.x;if(distance[j]>=0)continue;
    next[j]=k;distance[j]=distance[k]+1;q.push(j);
   }
  }
  field={next,distance};grid.routeCache.set(to,field);
 }
 if(field.distance[from]<0)return {distance:Infinity,path:[]};
 const path=[];
 if(withPath)for(let k=from;;k=field.next[k]){
  path.push({x:k%w,y:Math.floor(k/w)});if(k===to)break;
 }
 return {distance:field.distance[from],path};
}
function shortestPathCount(grid,start,goal){
 const q=[start],dist=new Map([[key(start.x,start.y),0]]),ways=new Map([[key(start.x,start.y),1]]);
 for(let i=0;i<q.length;i++){const p=q[i],pk=key(p.x,p.y),d=dist.get(pk);
  for(const n of neighbors(grid,p.x,p.y)){const nk=key(n.x,n.y);if(!dist.has(nk)){dist.set(nk,d+1);ways.set(nk,ways.get(pk));q.push(n);}else if(dist.get(nk)===d+1)ways.set(nk,Math.min(99,ways.get(nk)+ways.get(pk)));}
 }
 return ways.get(key(goal.x,goal.y))||0;
}
function routeCycle(grid,points){
 // Build the survivor's circuit from real walkable paths between the four
 // authored approach points. Never invent a rectangular path outside the loop.
 const sides=["north","east","south","west","north"],route=[];
 for(let i=0;i<sides.length-1;i++){
  const leg=shortest(grid,points[sides[i]],points[sides[i+1]],true).path;
  if(!leg.length)return [];
  route.push(...(i?leg.slice(1):leg));
 }
 if(route.length>1&&route.at(-1).x===route[0].x&&route.at(-1).y===route[0].y)route.pop();
 // A usable chase circuit must be a closed walk with enough distinct floor.
 const unique=new Set(route.map(p=>key(p.x,p.y)));
 return unique.size>=12?route:[];
}
function hasLineOfSight(grid,a,b){
 let x0=Math.floor(a.x/TILE),y0=Math.floor(a.y/TILE),x1=Math.floor(b.x/TILE),y1=Math.floor(b.y/TILE);
 const dx=Math.abs(x1-x0),dy=Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;
 let err=dx-dy;
 while(x0!==x1||y0!==y1){
  const e2=2*err;
  if(e2>-dy){err-=dy;x0+=sx;}
  if(e2<dx){err+=dx;y0+=sy;}
  if((x0!==x1||y0!==y1)&&grid.wall.has(key(x0,y0)))return false;
 }
 return true;
}
function simulateOneChase(grid,route,startIndex,direction,killerOffset,lengths){
 if(route.length<12)return 0;
 let survivorDistance=0;
 const survivorStart=route[startIndex%route.length];
 const killerStart=route[(startIndex+killerOffset)%route.length];
 let killer={x:(killerStart.x+.5)*TILE,y:(killerStart.y+.5)*TILE},survivor={x:(survivorStart.x+.5)*TILE,y:(survivorStart.y+.5)*TILE},elapsed=0,attackProgress=0,attackFacing=0,recoveryRemaining=0,pathRefresh=0,currentPath=[],pathIndex=0;
 const routeLength=lengths.at(-1);
 while(elapsed<MAX_CHASE_SECONDS){
  survivorDistance=(survivorDistance+SURVIVOR_BASE.runSpeed*DT)%routeLength;
  // Arc-length interpolation: both directions follow the same continuous
  // segments, and diagonal legs take the correct time to traverse.
  const step=((lengths[startIndex]+direction*survivorDistance)%routeLength+routeLength)%routeLength;
  let index=0;while(index+1<route.length&&lengths[index+1]<=step)index++;
  const fraction=(step-lengths[index])/(lengths[index+1]-lengths[index]);
  const a=route[index],b=route[(index+1)%route.length];
  survivor={x:(a.x+(b.x-a.x)*fraction+.5)*TILE,y:(a.y+(b.y-a.y)*fraction+.5)*TILE};
  const kt={x:Math.max(1,Math.min(grid.w-2,Math.floor(killer.x/TILE))),y:Math.max(1,Math.min(grid.h-2,Math.floor(killer.y/TILE)))};
  const st={x:Math.max(1,Math.min(grid.w-2,Math.floor(survivor.x/TILE))),y:Math.max(1,Math.min(grid.h-2,Math.floor(survivor.y/TILE)))};
  // The live killer AI refreshes routes periodically, not every frame. Cache
  // the path briefly to keep the multi-scenario lab fast and representative.
  if(pathRefresh<=0||!currentPath.length){
   currentPath=shortest(grid,kt,st,true).path;pathIndex=0;pathRefresh=0.3;
  }
  if(!currentPath.length)break;
  while(pathIndex+1<currentPath.length&&kt.x===currentPath[pathIndex+1].x&&kt.y===currentPath[pathIndex+1].y)pathIndex++;
  const next=currentPath[Math.min(pathIndex+1,currentPath.length-1)];
  const target=next?{x:(next.x+.5)*TILE,y:(next.y+.5)*TILE}:survivor;
  pathRefresh-=DT;
  const dx=target.x-killer.x,dy=target.y-killer.y,d=Math.hypot(dx,dy);
  const movementScale=attackProgress>0?0.82:(recoveryRemaining>0?0.25:1);
  const move=STANDARD_KILLER_SPEED*movementScale*DT;
  if(d<=move){killer={x:target.x,y:target.y};}else{killer.x+=dx/d*move;killer.y+=dy/d*move;}
  const gap=Math.hypot(killer.x-survivor.x,killer.y-survivor.y);
  const visible=gap<=STANDARD_ATTACK_REACH&&hasLineOfSight(grid,killer,survivor);
  if(attackProgress>0){
   attackProgress+=DT;
   if(attackProgress>=STANDARD_ATTACK_WINDUP){
    let diff=Math.atan2(survivor.y-killer.y,survivor.x-killer.x)-attackFacing;
    while(diff>Math.PI)diff-=Math.PI*2;
    while(diff< -Math.PI)diff+=Math.PI*2;
    const allowance=gap>0?Math.asin(Math.min(1,(SURVIVOR_BASE.radius+16)/gap)):Math.PI;
    if(visible&&Math.abs(diff)<=STANDARD_ATTACK_ARC/2+allowance)return elapsed+DT;
    attackProgress=0;recoveryRemaining=1.5;
   }
  }else if(recoveryRemaining>0){
   recoveryRemaining=Math.max(0,recoveryRemaining-DT);
  }else if(visible){
   attackFacing=Math.atan2(survivor.y-killer.y,survivor.x-killer.x);
   attackProgress=DT;
  }
  elapsed+=DT;
 }
 return MAX_CHASE_SECONDS;
}
function simulatePerfectChase(grid,route){
 if(route.length<12)return {average:0,min:0,max:0,samples:[]};
 const offsets=[Math.max(2,Math.floor(route.length*.12)),Math.max(2,Math.floor(route.length*.25)),Math.max(2,Math.floor(route.length*.38)),Math.max(2,Math.floor(route.length*.5))];
 const samples=[],lengths=[0];
 for(let i=0;i<route.length;i++){
  const a=route[i],b=route[(i+1)%route.length];
  lengths.push(lengths.at(-1)+Math.hypot(a.x-b.x,a.y-b.y)*TILE);
 }
 for(let start=0;start<route.length;start+=Math.max(1,Math.floor(route.length/8))){
  for(const direction of [1,-1])for(const offset of offsets){
   samples.push(simulateOneChase(grid,route,start,direction,offset,lengths));
  }
 }
 const sorted=[...samples].sort((a,b)=>a-b);
 return {average:samples.reduce((a,b)=>a+b,0)/samples.length,min:sorted[0],max:sorted.at(-1),samples:samples.length};
}
function resourceTouchesRoute(resource,route,grid){
 if(!resource||!route.length)return false;
 const {x,y}=resource,vertical=resource.dir==="h"||resource.axis==="v";
 // A nearby socket from the full map is not necessarily part of the isolated
 // structure. Do not award resource value unless the tested walls support it.
 const dx=vertical?0:1,dy=vertical?1:0;
 if(!grid.wall.has(key(x+dy,y+dx))||!grid.wall.has(key(x-dy,y-dx))||
    grid.wall.has(key(x+dx,y+dy))||grid.wall.has(key(x-dx,y-dy))||
    grid.wall.has(key(x,y))!==Boolean(resource.axis))return false;
 return route.some(p=>Math.abs(p.x-resource.x)+Math.abs(p.y-resource.y)<=2);
}
function orientationMetrics(loop,turns){
 const shape=rotateCells(loop,turns),grid={...shape};
 const entries=Object.values(shape.points),pairs=[];
 for(let i=0;i<entries.length;i++)for(let j=i+1;j<entries.length;j++){
  const a=entries[i],b=entries[j],route=shortest(grid,a,b),count=shortestPathCount(grid,a,b);
  pairs.push({from:a.label,to:b.label,distanceTiles:route.distance,shortestRoutes:count,connected:Number.isFinite(route.distance)});
 }
 const connected=pairs.every(p=>p.connected),multiRoute=pairs.every(p=>p.shortestRoutes>=2);
 const route=routeCycle(grid,shape.points),chase=simulatePerfectChase(grid,route),rawLifetime=chase.average;
 const palletInRoute=resourceTouchesRoute(shape.pallet,route,grid),windowInRoute=resourceTouchesRoute(shape.window,route,grid);
 // Resource value is counted only when the simulated survivor circuit can
 // actually reach the authored resource; one pallet and one window maximum.
 const palletExtension=palletInRoute?SURVIVOR_BASE.palletStun+Math.max(...Object.values(KILLERS).map(k=>k.palletBreakTime)):0;
 const windowExtension=windowInRoute?Math.max(0,Math.max(...Object.values(KILLERS).map(k=>k.vaultTime))-SURVIVOR_BASE.vaultTime):0;
 const resourceBonus=palletExtension+windowExtension;
 const lifetime=Math.min(MAX_CHASE_SECONDS,rawLifetime+resourceBonus);
 const surv=rating(lifetime),killer=escapeScore(lifetime);
 return {rotation:turns*90,entrances:Object.entries(shape.points).map(([side,p])=>({side,...p})),connectivity:{allPairsConnected:connected,allPairsHaveAlternateShortestRoutes:multiRoute,score:connected?(multiRoute?5:3):1,pairs},
  resources:{pallet:shape.pallet,window:shape.window,palletOnTestRoute:palletInRoute,windowOnTestRoute:windowInRoute},perfectChase:{simulatedSeconds:Number(rawLifetime.toFixed(1)),scenarioRangeSeconds:[Number(chase.min.toFixed(1)),Number(chase.max.toFixed(1))],scenarioCount:chase.samples,routeTiles:route.length,resourceExtensionSeconds:Number(resourceBonus.toFixed(2)),estimatedLifetimeSeconds:Number(lifetime.toFixed(1)),model:"0.1s grid pursuit on shortest reachable floor paths between N/E/S/W approach points; averaged across 8 survivor starts, both directions and 4 killer offsets; unobstructed attacks; no perks/add-ons"},
  survivorRating:surv,killerRating:killer,redrawRequired:!connected||surv===1||surv===5||killer===1||killer===5};
}
function svgFor(loop,results){
 const cell=14,pad=24,cols=2,rows=2,w=640,h=520;
 const panels=results.map((r,i)=>{
  const shape=rotateCells(loop,i),ox=(i%2)*320+pad,oy=Math.floor(i/2)*250+45;
  const maxW=270,maxH=170,scale=Math.min(maxW/shape.w,maxH/shape.h);
  const sx=ox,sy=oy;
  let body="";
  for(const k of shape.wall){const [x,y]=k.split(",").map(Number);body+=`<rect x="${sx+x*scale}" y="${sy+y*scale}" width="${scale}" height="${scale}" fill="#64748b"/>`;}
  for(const p of Object.values(shape.points)){body+=`<circle cx="${sx+(p.x+.5)*scale}" cy="${sy+(p.y+.5)*scale}" r="${Math.max(3,scale*.35)}" fill="#22c55e"/><text x="${sx+(p.x+.5)*scale}" y="${sy+(p.y+.5)*scale-5}" font-size="8" fill="#fff" text-anchor="middle">${p.label}</text>`;}
  return `<text x="${sx}" y="${sy-12}" font-size="13" fill="#fff">${r.rotation}° · S ${r.survivorRating}/5 · K ${r.killerRating}/5 · ${r.perfectChase.estimatedLifetimeSeconds}s</text>${body}`;
 }).join("");
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#0b1220"/><text x="24" y="24" fill="#fff" font-size="17">${loop.id} · ${loop.type}</text>${panels}</svg>`;
}
// The isolated pursuit proxy is diagnostic. The actual randomized layouts
// are the authoritative source for resource connectivity and detour bounds.
const liveLayouts=[];
for(const map of getAuthoredMapCatalog())for(let seed=1;seed<=8;seed++){
 const layout=createArenaLayout(map.id,seed*2654435761>>>0),grid=buildMap(layout);
 const blocked=new Set(layout.lockers.map(p=>`${p.x},${p.y}`));
 const resources=[...layout.pallets.map(p=>({...p,kind:"pallet"})),...layout.windows.map(p=>({...p,kind:"window"}))].map(p=>({...p,bypassTiles:measureResourceBypass(grid,p,blocked)}));
 for(const p of resources)assert.ok(p.bypassTiles<=CHASE_BYPASS_LIMIT,`${map.name} seed ${layout.mapSeed}: ${p.kind} bypass ${p.bypassTiles}`);
 liveLayouts.push({mapId:map.id,seed:layout.mapSeed,resources,maxBypassTiles:Math.max(...resources.map(p=>p.bypassTiles)),sectorCoverage:layout.mapMetrics.chaseResourceSectorCoverage});
}
const output=[],redraw=[];
for(const loop of catalog){
 assert.ok(loop.wallRects.length>0,`Loop ${loop.id} must retain its authored geometry`);
 const rotations=[0,1,2,3].map(turn=>orientationMetrics(loop,turn));
 const lifetimes=rotations.map(r=>r.perfectChase.estimatedLifetimeSeconds),spread=Math.max(...lifetimes)-Math.min(...lifetimes);
 const rotationStable=spread<=Math.max(2,Math.max(...lifetimes)*.2);
 const result={...loop,rotations,rotationStable,lifetimeSpreadSeconds:Number(spread.toFixed(1)),redrawRequired:!rotationStable||rotations.some(r=>r.redrawRequired)};
 output.push(result);if(result.redrawRequired)redraw.push({id:loop.id,type:loop.type,reason:[...new Set([!rotationStable?"rotation-dependent strength":"",...rotations.flatMap(r=>[r.connectivity.score<3?"disconnected approach pair(s)":"",r.survivorRating===1?"survivor too weak (1/5)":r.survivorRating===5?"survivor too strong / killer too weak (5/5)":""])])].filter(Boolean)});
}
await mkdir("reports/loop-lab",{recursive:true});
for(const loop of output)await writeFile(`reports/loop-lab/${loop.id}.svg`,svgFor(loop,loop.rotations));
await writeFile("reports/loop-lab.json",JSON.stringify({liveLayouts,standardKiller:{speed:STANDARD_KILLER_SPEED,attackRange:STANDARD_ATTACK_RANGE,attackReach:STANDARD_ATTACK_REACH,attackArc:STANDARD_ATTACK_ARC,attackWindup:STANDARD_ATTACK_WINDUP,perks:[],addons:[]},calibration:{referenceLeadTiles:8,referenceOpenChaseSeconds:Number(REFERENCE_OPEN_CHASE_SECONDS.toFixed(2)),ratingThresholdsSeconds:RATING_THRESHOLDS.map(v=>Number(v.toFixed(2)))},survivor:{runSpeed:SURVIVOR_BASE.runSpeed,perks:[],addons:[]},loopCount:output.length,redrawCount:redraw.length,loops:output,redrawQueue:redraw},null,2));
const rows=output.map(l=>{
 const values=l.rotations.map(r=>r.perfectChase.estimatedLifetimeSeconds);
 const scores=l.rotations.map(r=>r.survivorRating).join("/");
 return `| ${l.mapName} | ${l.type} | ${l.id} | ${Math.min(...values).toFixed(1)}–${Math.max(...values).toFixed(1)}s | ${scores} | ${l.rotationStable?"Yes":"No"} | ${l.redrawRequired?"REVIEW":"Keep"} |`;
});
const individualReviews=output.map(l=>{
 const orientations=l.rotations.map(r=>`${r.rotation}° ${r.perfectChase.estimatedLifetimeSeconds.toFixed(1)}s (S${r.survivorRating}/K${r.killerRating}, ${r.perfectChase.routeTiles} route tiles)`).join("; ");
 const resources=l.rotations.map(r=>`${r.rotation}° pallet ${r.resources.palletOnTestRoute?"usable":"not on route"}, window ${r.resources.windowOnTestRoute?"usable":"not on route"}`).join("; ");
 const reasons=l.redrawRequired?redraw.find(x=>x.id===l.id)?.reason.join(", "):"within target band";
 return `- **${l.id} — ${l.mapName}, ${l.type}:** ${reasons}. ${orientations}. Resources: ${resources}. Connectivity: ${l.rotations.map(r=>r.connectivity.score).join("/")}/5.`;
});
const markdown=`# Nightfall Loop Testing Lab

- Actual seeded layouts: **${liveLayouts.length}**; all live resource bypasses are at most **${CHASE_BYPASS_LIMIT} walking tiles**, with an alternate route.
- Isolated handcrafted structures: **${output.length}**
- Standard Killer: **${STANDARD_KILLER_SPEED.toFixed(1)} world units/s**, effective attack reach ${STANDARD_ATTACK_REACH.toFixed(1)} (configured range + survivor radius + in-game reach allowance), ${STANDARD_ATTACK_WINDUP.toFixed(2)}s windup and ${STANDARD_ATTACK_ARC.toFixed(2)} rad attack arc; no perks or add-ons.
- Rating calibration: an **8-tile open-ground lead** is the reference chase, taking ${REFERENCE_OPEN_CHASE_SECONDS.toFixed(1)}s to close after effective attack reach. Ratings use 20%, 33%, 52% and 70% of that reference as their boundaries (${RATING_THRESHOLDS.map(v=>v.toFixed(1)).join("s, ")}s).
- Survivor: **${SURVIVOR_BASE.runSpeed} world units/s**, no perks or add-ons.
- Every structure is tested at 0°, 90°, 180° and 270°.
- Entrances/exits: north, east, south and west test points; all 6 pairwise routes are checked.
- Survivor route is built from reachable floor paths connecting the north/east/south/west approaches around the authored walls; it is not a bounding-box perimeter. Pallet/window value is counted only when the actual isolated geometry supports it and the route passes within two tiles of that resource.
- The grid-pursuit lifetime proxy averages multiple start positions, both survivor route directions and four killer approach offsets. It models the game's 82% movement during attack windup, recovery movement after a missed attack, attack arc, effective reach, and line of sight. This remains a deterministic grid-pursuit estimate using the game's movement/attack constants, not a substitute for human playtests.
- Rating scale: 1 = weak for that side, 5 = strong for that side. Scores are derived from estimated chase lifetime; 2–4 is the desired balance band.
- Redraw queue: **${redraw.length}** structures.

| Map | Structure | Test ID | Lifetime range | Survivor scores (0/90/180/270°) | Rotation stable | Review |
|---|---|---|---:|---:|---:|---|---|
${rows.join("\n")}

## Individual structure review
${individualReviews.join("\n")}

## Review queue
${redraw.length?redraw.map(x=>`- **${x.id}** (${x.type}): ${x.reason.join(", ")}`).join("\n"):"No structures flagged. Review all four orientation maps before approval."}

Each SVG in reports/loop-lab/ shows all four rotations with marked entry/exit test points. Full connectivity, route counts, scenario ranges, resource contacts, and per-orientation scores are in reports/loop-lab.json. Flags are review recommendations only; no authored walls or loop geometry are changed automatically.
`;
await writeFile("reports/loop-lab.md",markdown);
console.log(`Validated ${liveLayouts.length} live layouts; maximum resource bypass ${Math.max(...liveLayouts.map(l=>l.maxBypassTiles))} tiles.`);
console.log(`Loop Lab tested ${output.length} structures × 4 rotations. ${redraw.length} flagged for review.`);
console.log(redraw.slice(0,20));
await vite.close();
// Preserve the verified balance band as a regression check; a deliberate
// retune should update the geometry or review the lab assumptions explicitly.
assert.equal(redraw.length,0,"Loop lab found structures outside the current review band; inspect reports/loop-lab.md");
