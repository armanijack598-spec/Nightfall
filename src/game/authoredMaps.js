// Hand-authored NIGHTFALL arenas. Geometry and loop structures are fixed;
// only gameplay interactables are randomized among validated floor/sockets.
import { MAP_DEF, MAP_W, MAP_H } from "./config";
import { buildMap } from "./navigation";
const id=(x,y)=>`${x},${y}`;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const sector=p=>Math.min(2,Math.floor(p.x/MAP_W*3))+3*Math.min(2,Math.floor(p.y/MAP_H*3));
const rect=(w,x,y,ww,h=1)=>w.push({x1:x,y1:y,x2:x+ww-1,y2:y+h-1});
function loop(w,l,x,y,type,n,variant){
 const wallStart=w.length;
 let width=9,height=9;
 if(type==="long_wall"){rect(w,x,y,8);rect(w,x+2,y+4,1,3);width=8;height=7;}
 else if(type==="L"){
  // A compact 4x4 footprint in the final scaled arena (the former 7–8 tile arms made the circuit too long).
  width=4;height=4;
  while(Math.round((x+width-1)*MAP_W/112)-Math.round(x*MAP_W/112)+1<4)width++;
  while(Math.round((y+height-1)*MAP_H/84)-Math.round(y*MAP_H/84)+1<4)height++;
  rect(w,x,y,1,height);rect(w,x,y+height-1,width);
 }
 else if(type==="U"){rect(w,x,y,1,7);rect(w,x+6,y,1,7);rect(w,x,y+6,2);rect(w,x+5,y+6,2);width=7;height=7;}
 else if(type==="T"){rect(w,x+3,y,1,7);rect(w,x,y+3,7);width=7;height=7;}
 else if(type==="offset_u"){rect(w,x,y,1,7);rect(w,x+6,y+2,1,5);rect(w,x,y+6,2);rect(w,x+4,y+6,1);width=7;height=7;}
 else if(type==="short_wall"){rect(w,x,y,7);rect(w,x+1,y+1,1,3);width=7;height=4;}
 else if(type==="corner"){rect(w,x,y,1,6);rect(w,x,y+5,6);rect(w,x+5,y+3,1,3);width=6;height=6;}
 else if(type==="double_wall"){rect(w,x,y,variant==="split"?5:7);rect(w,x,y+4,variant==="split"?2:7);if(variant==="split")rect(w,x+5,y+4,2);rect(w,x+2,y+1,1,2);rect(w,x+5,y+1,1,2);width=7;height=5;}
 else {rect(w,x,y,variant==="open"?5:7);rect(w,x,y+6,7);rect(w,x,y,1,2);rect(w,x+6,y+4,1,3);rect(w,x+3,y+2,1,2);width=7;height=7;}
 l.push({type,x,y,w:width,h:height,id:n,wallRects:w.slice(wallStart).map(r=>({...r}))});
}
function pallet(w,s,x,y,dir){if(dir==="v"){rect(w,x,y-1,1);rect(w,x,y+1,1);}else{rect(w,x-1,y,1);rect(w,x+1,y,1);}s.push({x,y,dir});}
function windowSpot(w,s,x,y,axis){rect(w,x,y,1);if(axis==="h"){rect(w,x,y-1,1);rect(w,x,y+1,1);}else{rect(w,x-1,y,1);rect(w,x+1,y,1);}s.push({x,y,axis});}
function define(id,name,theme,description,loopSpecs,pallets,windows,spawns,killerSpawns,gateY,landmark){
 const walls=[],loops=[],palletSpots=[],windowSpots=[];
 loopSpecs.forEach(([x,y,t,variant],i)=>loop(walls,loops,x,y,t,i,variant));
 for(const [x,y,w,h] of landmark)rect(walls,x,y,w,h);
 pallets.forEach(p=>pallet(walls,palletSpots,...p));
 windows.forEach(p=>windowSpot(walls,windowSpots,...p));
 return {id,name,theme,description,walls,loops,palletSpots,windowSpots,survivorSpawns:spawns,killerSpawns,gateSpawnSockets:{left:[gateY-16,gateY-8,gateY,gateY+8,gateY+16],right:[gateY-16,gateY-8,gateY,gateY+8,gateY+16]},gates:[{x:0,y:gateY,w:1,h:2,side:"left"},{x:MAP_W-1,y:gateY,w:1,h:2,side:"right"}]};
}
const MAPS=[
 define("nightfall-overgrowth","The Overgrowth","Abandoned chapel and reclaimed gardens","A broken chapel anchors a ring of garden courts, orchard lanes and offset stone paths.",
 [[17,15,"long_wall"],[46,14,"L"],[78,15,"U"],[17,48,"jungle_gym"],[46,48,"long_wall"],[78,47,"L"],[32,31,"U"],[64,31,"jungle_gym"],[7,30,"L"],[94,30,"U"],[8,55,"long_wall"],[94,55,"jungle_gym"],[32,22,"T"],[64,22,"offset_u"],[32,41,"short_wall"],[64,41,"corner"],[8,41,"double_wall","split"],[94,41,"T"]],
 [[30,25,"v"],[59,25,"v"],[91,25,"v"],[30,62,"v"],[59,62,"v"],[91,62,"v"],[40,43,"h"],[73,43,"h"]],
 [[38,27,"h"],[69,27,"h"],[101,27,"h"],[38,66,"h"],[69,66,"h"],[101,66,"h"]],
 [{x:8,y:8},{x:11,y:8},{x:8,y:11},{x:11,y:11}],
 {stalker:{x:103,y:75},trapper:{x:101,y:72},infector:{x:104,y:69}},39,
 [[50,31,4,1],[57,31,5,1],[50,31,1,9],[61,31,1,9],[50,39,4,1],[56,39,5,1],[54,35,1,2],[58,34,1,3],
 [22,8,7,1],[22,8,1,5],[84,8,8,1],[91,8,1,6],[22,72,8,1],[22,68,1,4],[82,72,8,1],[89,67,1,5],[54,7,1,7],[54,69,1,7],[34,10,1,5],[75,10,1,5],[35,69,1,5],[75,69,1,5]]),
 define("nightfall-broken-circuit","The Broken Circuit","Derelict power station","A transformer hall divides the site into machine yards, cable trenches and staggered service lanes.",
 [[15,13,"L"],[45,13,"long_wall"],[76,13,"jungle_gym"],[15,48,"U"],[46,48,"L"],[78,47,"long_wall"],[31,30,"jungle_gym"],[64,31,"U"],[8,30,"U"],[94,30,"long_wall"],[8,55,"jungle_gym"],[94,55,"L"],[32,22,"T"],[64,22,"offset_u"],[32,41,"short_wall"],[64,41,"corner"],[8,41,"double_wall","split"],[94,41,"T"]],
 [[28,24,"v"],[58,24,"v"],[91,24,"v"],[28,63,"v"],[59,63,"v"],[92,63,"v"],[39,44,"h"],[74,44,"h"]],
 [[36,27,"h"],[68,27,"h"],[101,27,"h"],[36,67,"h"],[69,67,"h"],[101,67,"h"]],
 [{x:9,y:72},{x:12,y:72},{x:9,y:75},{x:12,y:75}],
 {stalker:{x:103,y:9},trapper:{x:100,y:12},infector:{x:104,y:15}},41,
 [[45,29,7,1],[56,29,7,1],[45,29,1,12],[62,29,1,12],[45,40,7,1],[56,40,7,1],[51,33,1,3],[58,34,1,3],[8,27,12,1],[92,27,12,1],
 [22,8,10,1],[22,8,1,5],[78,8,12,1],[89,8,1,5],[21,70,10,1],[30,66,1,5],[78,71,10,1],[87,66,1,5],[55,7,1,8],[55,68,1,8],[36,10,1,5],[72,10,1,5],[36,69,1,5],[72,69,1,5]]),
 define("nightfall-hollow-grounds","The Hollow Grounds","Overgrown cemetery","A sunken central hollow is ringed by mausoleum courts, offset grave rows and broken stone corridors.",
 [[16,14,"U"],[47,14,"jungle_gym"],[78,14,"L"],[16,49,"long_wall"],[47,49,"U"],[78,48,"jungle_gym"],[31,31,"L"],[64,31,"long_wall"],[8,30,"long_wall"],[94,30,"L"],[8,55,"U"],[94,55,"jungle_gym"],[32,22,"T"],[64,22,"offset_u"],[32,41,"short_wall"],[64,41,"corner"],[8,41,"double_wall","split"],[94,41,"T"]],
 [[29,25,"v"],[60,25,"v"],[92,25,"v"],[29,64,"v"],[60,64,"v"],[92,64,"v"],[40,44,"h"],[75,44,"h"]],
 [[37,27,"h"],[70,27,"h"],[101,27,"h"],[37,68,"h"],[70,68,"h"],[101,68,"h"]],
 [{x:9,y:8},{x:12,y:8},{x:9,y:11},{x:12,y:11}],
 {stalker:{x:102,y:75},trapper:{x:99,y:72},infector:{x:104,y:69}},40,
 [[48,31,6,1],[58,31,6,1],[48,31,1,10],[63,31,1,10],[48,40,6,1],[58,40,5,1],[54,35,1,2],[59,34,1,3],[8,29,8,1],[96,29,8,1],[8,57,8,1],[96,57,8,1],
 [23,8,8,1],[23,8,1,6],[80,8,9,1],[88,8,1,6],[23,70,9,1],[31,66,1,5],[79,70,10,1],[88,65,1,6],[55,8,1,7],[55,68,1,7],[36,10,1,5],[73,10,1,5],[36,69,1,5],[73,69,1,5]])
,
 define("nightfall-mothers-dwelling","Mother's Dwelling","Fogbound rural homestead","A sprawling, irregular homestead built around a central house, with a detached smoke house, twelve numbered loop sites and distinct upper and lower middle lanes.",
 [[10,18,"L"],[32,3,"corner"],[64,17,"U"],[91,17,"long_wall"],[101,28,"L"],[101,43,"corner"],[84,54,"U"],[59,66,"long_wall"],[31,66,"L"],[14,66,"U"],[14,35,"double_wall"],[29,35,"jungle_gym","open"]],
 [[27,24,"v"],[55,22,"v"],[88,24,"v"],[101,39,"v"],[79,52,"v"],[54,62,"v"],[25,62,"v"],[18,39,"h"],[47,12,"v"],[72,37,"v"],[47,53,"v"]],
 [[34,26,"h"],[62,23,"h"],[95,25,"h"],[95,47,"h"],[72,56,"h"],[45,64,"h"]],
 [{x:24,y:72},{x:27,y:72},{x:24,y:75},{x:27,y:75}],
 {stalker:{x:105,y:40},trapper:{x:103,y:37},infector:{x:106,y:44}},40,
 [
 // The arena's irregular outline is represented by its loop clusters and
 // edge clearings. Keep the playable interior open; the shared map border
 // supplies the hard boundary and avoids splitting the spawn-connected floor.
 // Central Mother's Dwelling footprint.
 [45,29,7,1],[56,29,7,1],[45,29,1,12],[62,29,1,12],
 [45,40,7,1],[56,40,7,1],[51,33,1,3],[58,34,1,3],
 // Detached smoke house in the lower-left court.
 [34,55,7,1],[34,55,1,5],[40,55,1,5],[34,59,5,1]
 ])];
MAPS[3].decorations = [
 {x:51,y:26,type:"tree"},{x:42,y:25,type:"shrub"},{x:68,y:28,type:"tree"},
 {x:16,y:27,type:"shrub"},{x:27,y:47,type:"stone"},{x:75,y:43,type:"tree"},
 {x:91,y:35,type:"shrub"},{x:94,y:59,type:"tree"},{x:74,y:65,type:"stone"},
 {x:48,y:72,type:"shrub"},{x:25,y:57,type:"tree"},{x:16,y:48,type:"weed"},
 {x:40,y:16,type:"weed"},{x:83,y:20,type:"shrub"}
];
MAPS[0].decorations = [{x:22,y:10,type:"tree"},{x:40,y:9,type:"shrub"},{x:70,y:10,type:"tree"},{x:92,y:12,type:"tree"},{x:11,y:31,type:"shrub"},{x:101,y:34,type:"tree"},{x:24,y:43,type:"stone"},{x:88,y:43,type:"shrub"},{x:15,y:68,type:"tree"},{x:42,y:73,type:"stone"},{x:70,y:75,type:"tree"},{x:95,y:68,type:"shrub"},{x:35,y:20,type:"weed"},{x:76,y:22,type:"weed"},{x:34,y:57,type:"stone"},{x:85,y:57,type:"weed"}];
MAPS[1].decorations = [{x:22,y:10,type:"barrel"},{x:37,y:9,type:"debris"},{x:69,y:10,type:"barrel"},{x:91,y:12,type:"debris"},{x:10,y:30,type:"cable"},{x:101,y:34,type:"debris"},{x:25,y:44,type:"barrel"},{x:88,y:44,type:"cable"},{x:16,y:66,type:"debris"},{x:40,y:73,type:"barrel"},{x:71,y:75,type:"debris"},{x:95,y:67,type:"cable"},{x:35,y:21,type:"debris"},{x:76,y:22,type:"barrel"},{x:34,y:57,type:"cable"},{x:85,y:57,type:"debris"}];
MAPS[2].decorations = [{x:22,y:10,type:"grave"},{x:40,y:9,type:"weed"},{x:70,y:10,type:"grave"},{x:92,y:12,type:"grave"},{x:11,y:31,type:"weed"},{x:101,y:34,type:"grave"},{x:24,y:43,type:"stone"},{x:88,y:43,type:"grave"},{x:15,y:68,type:"grave"},{x:42,y:73,type:"stone"},{x:70,y:75,type:"grave"},{x:95,y:68,type:"weed"},{x:35,y:20,type:"weed"},{x:76,y:22,type:"grave"},{x:34,y:57,type:"stone"},{x:85,y:57,type:"weed"}];
 
// Refit the handcrafted layouts to the compact 96x72 arena. This scales
// authored geometry and spawn/object sockets together; it does not generate
// or randomize map structure. Only gameplay interactables remain randomized.
const SCALE_X = MAP_W / 112;
const SCALE_Y = MAP_H / 84;
const scaleX = value => Math.round(value * SCALE_X);
const scaleY = value => Math.round(value * SCALE_Y);
// Chase-lab tested repairs expressed in final arena tiles. Applying after
// the legacy coordinate refit avoids rounding a one-tile gap into a wall.
// Each form has a distinct route identity; all retain open approaches.
const LOOP_REPAIRS={
 L:[[0,0,1,5],[0,4,5,1],[4,1,1,3]],
 long_wall:[[0,0,7,1],[2,4,5,1],[6,3,1,2]],
 long_wall_open:[[0,0,7,1],[1,3,5,1],[5,3,1,2]],
 T:[[0,0,6,1],[2,1,1,4],[0,4,5,1]],
 short_wall:[[0,0,6,1],[0,1,1,3],[3,3,3,1]],
 corner:[[0,0,1,5],[0,4,5,1],[4,2,1,3],[3,0,2,1]],
 offset_u:[[0,0,1,6],[5,2,1,4],[0,5,2,1],[4,5,2,1]],
 double_wall:[[0,0,5,1],[0,4,6,1],[2,1,1,2]],
 jungle_gym:[[0,0,6,1],[0,4,5,1],[0,0,1,2],[4,3,1,2],[2,2,1,1]],
};
function reviseLoop(map,loop){
 const mother=map.id==="nightfall-mothers-dwelling";
 if(mother&&((loop.type==="double_wall")||(loop.type==="corner"&&loop.id===5)))return loop;
 if(loop.type==="jungle_gym"&&!(mother&&loop.id===11))return loop;
 const key=loop.type==="long_wall"&&loop.id%2===0?"long_wall_open":loop.type;
 const template=LOOP_REPAIRS[key];if(!template)return loop;
 const wallRects=template.map(([dx,dy,w,h])=>({x1:loop.x+dx,y1:loop.y+dy,x2:loop.x+dx+w-1,y2:loop.y+dy+h-1}));
 return {...loop,w:Math.max(...template.map(([x,,w])=>x+w)),h:Math.max(...template.map(([,y,,h])=>y+h)),wallRects};
}
for (const map of MAPS) {
 const palletTargets = map.palletSpots.map(p => ({...p,x:scaleX(p.x),y:scaleY(p.y)}));
 const windowTargets = map.windowSpots.map(p => ({...p,x:scaleX(p.x),y:scaleY(p.y)}));
 map.walls = map.walls.map(r => {
  const x1=scaleX(r.x1), y1=scaleY(r.y1);
  return {x1,y1,x2:Math.max(x1,scaleX(r.x2)),y2:Math.max(y1,scaleY(r.y2))};
 });
 const originalLoopWallCount=map.loops.reduce((n,p)=>n+p.wallRects.length,0);
 map.loops = map.loops.map(p => {
  const x=scaleX(p.x), y=scaleY(p.y);
  return {...p,x,y,w:Math.max(1,scaleX(p.x+p.w-1)-x+1),h:Math.max(1,scaleY(p.y+p.h-1)-y+1),
   wallRects:p.wallRects.map(r=>({x1:scaleX(r.x1),y1:scaleY(r.y1),x2:scaleX(r.x2),y2:scaleY(r.y2)}))};
 });
 map.loops=map.loops.map(loop=>reviseLoop(map,loop));
 map.walls=[...map.loops.flatMap(loop=>loop.wallRects),...map.walls.slice(originalLoopWallCount)];
 map.survivorSpawns = map.survivorSpawns.map(p => ({...p,x:scaleX(p.x),y:scaleY(p.y)}));
 map.killerSpawns = Object.fromEntries(Object.entries(map.killerSpawns).map(([key,p])=>[key,{...p,x:scaleX(p.x),y:scaleY(p.y)}]));
 map.gateSpawnSockets = {
  left: map.gateSpawnSockets.left.map(scaleY),
  right: map.gateSpawnSockets.right.map(scaleY),
 };
 map.gates = map.gates.map(g => ({...g,x:g.side==="left"?0:MAP_W-1,y:scaleY(g.y)}));
 map.decorations = (map.decorations||[]).map(p=>({...p,x:scaleX(p.x),y:scaleY(p.y)}));
 // Mother's Dwelling needs more real pallet structures than its original loops provide.
 // Add separated two-wall supports on open lanes; each pair creates one valid pallet
 // socket while leaving the center tile and its side approaches walkable.
 if(map.id==="nightfall-mothers-dwelling"){
  const supportCenters=[[19,13],[39,13],[58,11],[84,13],[8,45],[37,48],[58,49],[84,46],[7,60],[44,62],[70,61],[91,59]];
  for(const [x,y] of supportCenters){
   map.walls.push({x1:x,y1:y-1,x2:x,y2:y-1},{x1:x,y1:y+1,x2:x,y2:y+1});
  }
 }
 const socketMap = buildMap({...MAP_DEF,wallRects:map.walls,gaps:[],windows:[],crates:[],gates:[]});
 const findSockets = (targets, valid, used, orientationKey, alternate) => targets.map(target => {
  const orientations = [target[orientationKey], alternate(target[orientationKey])];
  for(let radius=0;radius<=24;radius++) {
   for(let dy=-radius;dy<=radius;dy++) for(let dx=-radius;dx<=radius;dx++) {
    if(Math.abs(dx)+Math.abs(dy)!==radius) continue;
    for(const orientation of orientations) {
     const candidate={...target,[orientationKey]:orientation,x:target.x+dx,y:target.y+dy},key=id(candidate.x,candidate.y);
     if(used.has(key)||!valid(socketMap,candidate)) continue;
     used.add(key);return candidate;
    }
   }
  }
  return null;
 }).filter(Boolean);
 map.palletSpots=findSockets(palletTargets,validPallet,new Set(),"dir",dir=>dir==="v"?"h":"v");
 map.windowSpots=findSockets(windowTargets,validWindow,new Set(),"axis",axis=>axis==="h"?"v":"h");
 if(map.palletSpots.length<6||map.windowSpots.length<4) {
  throw new Error(`Compact map refit lost chase-resource sockets on ${map.name}: ${map.palletSpots.length} pallets, ${map.windowSpots.length} windows`);
 }
}


export function getLoopTestCatalog(){
 return MAPS.flatMap(map=>{
  const usedPallets=new Set(),usedWindows=new Set();
  return map.loops.map((loop,index)=>{
   const center={x:loop.x+loop.w/2,y:loop.y+loop.h/2};
   const inside=item=>item.x>=loop.x-3&&item.x<=loop.x+loop.w+3&&item.y>=loop.y-3&&item.y<=loop.y+loop.h+3;
   const nearest=(items,used)=>items.map((item,i)=>({item,i,d:Math.hypot(item.x-center.x,item.y-center.y)})).filter(v=>!used.has(v.i)&&inside(v.item)).sort((a,b)=>a.d-b.d)[0];
   const p=nearest(map.palletSpots,usedPallets),w=nearest(map.windowSpots,usedWindows);
   const pallet=p?(usedPallets.add(p.i),{...p.item}):null;
   const window=w?(usedWindows.add(w.i),{...w.item}):null;
   return {id:`${map.id}-loop-${String(index+1).padStart(2,"0")}`,mapId:map.id,mapName:map.name,type:loop.type,x:loop.x,y:loop.y,w:loop.w,h:loop.h,wallRects:loop.wallRects.map(r=>({...r})),pallet,window};
  });
 });
}

function rngFor(seed){let s=seed>>>0;return()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);}
function shuffle(a,rng){const out=[...a];for(let i=out.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;}
function far(p,others,gap){return others.every(q=>dist(p,q)>=gap);}
function clear(map,x,y){if(x<2||y<2||x>=MAP_W-2||y>=MAP_H-2)return false;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(map.tileAt(x+dx,y+dy)!==0)return false;return true;}
export function getSpawnReachableTiles(map,layout,radius=0){
 const start=layout.survivorSpawns?.[0];if(!start||!clear(map,start.x,start.y))return new Set();
 const ok=(x,y)=>{if(x<1||y<1||x>=MAP_W-1||y>=MAP_H-1)return false;for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++)if(map.tileAt(x+dx,y+dy)!==0)return false;return true;};
 const seen=new Set([id(start.x,start.y)]),q=[start],dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
 for(let i=0;i<q.length;i++){const p=q[i];for(const [dx,dy] of dirs){const x=p.x+dx,y=p.y+dy,k=id(x,y);if(seen.has(k)||!ok(x,y)||(dx&&dy&&(!ok(p.x+dx,p.y)||!ok(p.x,p.y+dy))))continue;seen.add(k);q.push({x,y});}}
 return seen;
}
function spread(candidates,count,occupied,gap,rng){const pool=shuffle(candidates,rng),out=[],counts=Array(9).fill(0),covered=new Set(),target=Math.min(count,5);for(const p of pool){const s=sector(p);if(covered.has(s)||!far(p,occupied.concat(out),gap))continue;out.push(p);counts[s]++;covered.add(s);if(out.length===target)break;}for(const p of pool){const s=sector(p);if(out.includes(p)||counts[s]>=Math.ceil(count/3)||!far(p,occupied.concat(out),gap))continue;out.push(p);counts[s]++;if(out.length===count)break;}if(out.length<count){for(const p of pool){if(out.includes(p)||!far(p,occupied.concat(out),1.1))continue;out.push(p);if(out.length===count)break;}}return out;}
// Hook coverage uses floor routes, not Euclidean proximity. Four-neighbor
// walking distance is conservative (diagonal movement can only shorten it).
export function measureHookCoverage(map,hooks,blocked=new Set()){
 const distances=new Int16Array(MAP_W*MAP_H).fill(-1),queue=[];
 const isFloor=(x,y)=>x>0&&y>0&&x<MAP_W-1&&y<MAP_H-1&&map.tileAt(x,y)===0&&!blocked.has(id(x,y));
 for(const h of hooks){if(!isFloor(h.x,h.y))continue;const k=h.y*MAP_W+h.x;if(distances[k]>=0)continue;distances[k]=0;queue.push(k);}
 for(let i=0;i<queue.length;i++){
  const k=queue[i],x=k%MAP_W,y=Math.floor(k/MAP_W);
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const nx=x+dx,ny=y+dy,t=ny*MAP_W+nx;
   if(!isFloor(nx,ny)||distances[t]>=0)continue;
   distances[t]=distances[k]+1;queue.push(t);
  }
 }
 const sorted=queue.map(k=>distances[k]).sort((a,b)=>a-b);
 return {distances,mean:sorted.length?sorted.reduce((a,b)=>a+b,0)/sorted.length:Infinity,p95:sorted[Math.floor(sorted.length*.95)]??Infinity,max:sorted.at(-1)??Infinity,reachable:queue.length};
}
export const AUTHORED_HOOK_COUNT=20;
function placeCoveredHooks(map,floor,occupied,rng){
 const candidates=shuffle(floor,rng).filter(p=>far(p,occupied,3));
 const hooks=[];
 // Start with a balanced 5x4 lattice. Snap each target to safe floor while
 // preserving seeded variation among similarly good sockets.
 for(let row=0;row<4;row++)for(let col=0;col<5;col++){
  const target={x:(col+.5)*MAP_W/5+(rng()-.5)*3,y:(row+.5)*MAP_H/4+(rng()-.5)*3};
  const best=candidates.filter(p=>far(p,hooks,7)).sort((a,b)=>dist(a,target)-dist(b,target))[0];
  if(best)hooks.push(best);
 }
 // Fill any missing lattice position using walking-distance coverage.
 while(hooks.length<AUTHORED_HOOK_COUNT){
  const {distances}=measureHookCoverage(map,hooks);
  const best=candidates.filter(p=>far(p,hooks,7)).sort((a,b)=>distances[b.y*MAP_W+b.x]-distances[a.y*MAP_W+a.x])[0];
  if(!best)throw new Error("Unable to place coverage-based hooks.");
  hooks.push(best);
 }
 return hooks;
}
function pickDistinct(candidates,count,blocked,rng){const used=new Set(blocked.map(p=>id(p.x,p.y))),out=[];for(const p of shuffle(candidates,rng)){const k=id(p.x,p.y);if(used.has(k))continue;used.add(k);out.push(p);if(out.length===count)break;}return out;}
function validPallet(map,p){return p.dir==="v"?map.tileAt(p.x,p.y)===0&&map.tileAt(p.x,p.y-1)===1&&map.tileAt(p.x,p.y+1)===1&&map.tileAt(p.x-1,p.y)===0&&map.tileAt(p.x+1,p.y)===0:map.tileAt(p.x,p.y)===0&&map.tileAt(p.x-1,p.y)===1&&map.tileAt(p.x+1,p.y)===1&&map.tileAt(p.x,p.y-1)===0&&map.tileAt(p.x,p.y+1)===0;}
function validWindow(map,p){return p.axis==="h"?map.tileAt(p.x,p.y)===1&&map.tileAt(p.x,p.y-1)===1&&map.tileAt(p.x,p.y+1)===1&&map.tileAt(p.x-1,p.y)===0&&map.tileAt(p.x+1,p.y)===0:map.tileAt(p.x,p.y)===1&&map.tileAt(p.x-1,p.y)===1&&map.tileAt(p.x+1,p.y)===1&&map.tileAt(p.x,p.y-1)===0&&map.tileAt(p.x,p.y+1)===0;}
// Measure the walk around a blocked resource, from one legal approach tile
// to the other. A window is solid to walking; a dropped pallet is treated
// as solid even if the supplied grid still represents its standing state.
export const CHASE_BYPASS_LIMIT=14;
export function measureResourceBypass(map,p,blocked=new Set(),limit=MAP_W*MAP_H){
 const vertical=p.dir==="h"||p.axis==="v",dx=vertical?0:1,dy=vertical?1:0;
 const start=(p.y-dy)*MAP_W+p.x-dx,end=(p.y+dy)*MAP_W+p.x+dx,center=p.y*MAP_W+p.x;
 const floor=(x,y)=>x>0&&y>0&&x<MAP_W-1&&y<MAP_H-1&&map.tileAt(x,y)===0&&!blocked.has(id(x,y));
 if(!floor(p.x-dx,p.y-dy)||!floor(p.x+dx,p.y+dy))return Infinity;
 const distances=new Int16Array(MAP_W*MAP_H).fill(-1),queue=[start];distances[start]=0;
 for(let i=0;i<queue.length;i++){
  const k=queue[i],x=k%MAP_W,y=Math.floor(k/MAP_W),d=distances[k];
  if(k===end)return d;
  if(d>=limit)continue;
  for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const nx=x+u,ny=y+v,n=ny*MAP_W+nx;
   if(n===center||distances[n]>=0||!floor(nx,ny))continue;
   distances[n]=d+1;queue.push(n);
  }
 }
 return Infinity;
}
const coverage=points=>new Set(points.map(sector)).size;
export function getAuthoredMapCatalog(){return MAPS.map(({id,name,theme,description})=>({id,name,theme,description,authored:true}));}
export function createArenaLayout(mapId=null,seedOverride=null){
 const base=mapId?MAPS.find(map=>map.id===mapId):MAPS[Math.floor(Math.random()*MAPS.length)];
 if(!base)throw new Error(`Unknown authored map: ${mapId}`);
 const seed=seedOverride==null?(Math.random()*0xffffffff)>>>0:seedOverride>>>0,rng=rngFor(seed);
 const layout={...MAP_DEF,mapId:base.id,mapName:base.name,mapTheme:base.theme,mapDescription:base.description,decorations:(base.decorations||[]).map(p=>({...p})),wallRects:base.walls.map(p=>({...p})),gaps:[],windows:[],crates:[],loopTiles:base.loops.map(p=>({...p})),pallets:[],generators:[],hooks:[],lockers:[],removalStations:[],survivorSpawns:base.survivorSpawns.map(p=>({...p})),killerSpawns:Object.fromEntries(Object.entries(base.killerSpawns).map(([k,p])=>[k,{...p}])),gateSpawnSockets:{left:[...base.gateSpawnSockets.left],right:[...base.gateSpawnSockets.right]},
   gates:base.gates.map(g=>({...g,y:base.gateSpawnSockets[g.side][Math.floor(rng()*base.gateSpawnSockets[g.side].length)]})),mapSeed:seed};
 const structural=buildMap({...layout,gates:[],windows:[]}),reachable=getSpawnReachableTiles(structural,layout),floor=[];
 for(let y=2;y<MAP_H-2;y++)for(let x=2;x<MAP_W-2;x++)if(reachable.has(id(x,y))&&clear(structural,x,y))floor.push({x,y});
 if(reachable.size<4500||floor.length<2500)throw new Error(`Authored map ${base.name} has insufficient connected walkable area.`);
 // Candidate geometry is immutable; cache the validated sockets between matches.
 if(!base.chaseCandidates){
 const palletCandidates=[];
 const windowCandidates=[];
 for(let y=2;y<MAP_H-2;y++)for(let x=2;x<MAP_W-2;x++){
  for(const dir of ["v","h"]){const p={x,y,dir};if(validPallet(structural,p)&&reachable.has(id(x,y))&&measureResourceBypass(structural,p,new Set(),CHASE_BYPASS_LIMIT)<=CHASE_BYPASS_LIMIT)palletCandidates.push(p);}
  for(const axis of ["h","v"]){const p={x,y,axis};if(validWindow(structural,p)&&(axis==="h"?reachable.has(id(x-1,y))&&reachable.has(id(x+1,y)):reachable.has(id(x,y-1))&&reachable.has(id(x,y+1)))&&measureResourceBypass(structural,p,new Set(),CHASE_BYPASS_LIMIT)<=CHASE_BYPASS_LIMIT)windowCandidates.push(p);}
 }
 base.chaseCandidates={palletCandidates,windowCandidates};
 }
 const {palletCandidates,windowCandidates}=base.chaseCandidates;
 // Prefer different map sectors, then fill the remaining budget without
 // reducing the spacing rule. Retrying seed-shuffled orders avoids a greedy
 // early choice destroying the placement budget.
 const chooseSpread=(candidates,count,gap,existing=[])=>{
  let best=[];
  for(let attempt=0;attempt<12;attempt++){
   const ordered=shuffle(candidates,rng),chosen=[],counts=Array(9).fill(0);
   for(const p of existing)counts[sector(p)]++;
   while(chosen.length<count){
    const possible=ordered.filter(p=>!chosen.includes(p)&&far(p,chosen,gap));
    if(!possible.length)break;
    const min=Math.min(...possible.map(p=>counts[sector(p)]));
    const next=possible.find(p=>counts[sector(p)]===min);
    chosen.push(next);counts[sector(next)]++;
   }
   if(chosen.length===count)return chosen;
   if(chosen.length>best.length)best=chosen;
  }
  return best;
 };
 const targetPallets=base.id==="nightfall-mothers-dwelling"?12:6;
 const targetWindows=base.id==="nightfall-mothers-dwelling"?8:4;
 const pallets=chooseSpread(palletCandidates,targetPallets,base.id==="nightfall-mothers-dwelling"?7:6);
 // Windows replace wall tiles, so never open a wall supporting a selected pallet.
 const safeWindows=windowCandidates.filter(w=>pallets.every(p=>Math.abs(w.x-p.x)+Math.abs(w.y-p.y)>1));
 const windows=chooseSpread(safeWindows,targetWindows,9,pallets);
 if(pallets.length<targetPallets||windows.length<targetWindows)throw new Error(`Authored map ${base.name} has insufficient distributed chase resources: ${pallets.length}/${targetPallets} pallets, ${windows.length}/${targetWindows} windows.`);
 layout.pallets=pallets.map(p=>({...p}));layout.windows=windows.map(p=>({...p}));
 const occupied=layout.survivorSpawns.concat(Object.values(layout.killerSpawns),layout.pallets,layout.windows);
 const generators=spread(floor,7,occupied,7,rng);if(generators.length!==7)throw new Error("Unable to place seven generators.");
 layout.generators=generators.map(p=>({...p}));
 const hooks=placeCoveredHooks(structural,floor,occupied.concat(generators),rng);layout.hooks=hooks.map(p=>({...p}));
 const lockers=pickDistinct(floor.filter(p=>far(p,layout.pallets.concat(layout.windows),8)),4,occupied.concat(generators,hooks),rng);if(lockers.length!==4)throw new Error("Unable to place four lockers.");layout.lockers=lockers.map(p=>({...p}));
 const stations=pickDistinct(floor,4,occupied.concat(generators,hooks,lockers),rng);if(stations.length!==4)throw new Error("Unable to place four removal stations.");layout.removalStations=stations.map(p=>({...p}));
 const finalMap=buildMap(layout),finalReach=getSpawnReachableTiles(finalMap,layout);
 if(pallets.some(p=>!validPallet(finalMap,p)))throw new Error(`Invalid final pallet geometry on ${base.name}, seed=${seed}.`);
 layout.spawnConnectivity=layout.survivorSpawns.concat(Object.values(layout.killerSpawns)).every(p=>finalReach.has(id(p.x,p.y)));
 if(!layout.spawnConnectivity)throw new Error(`A spawn is disconnected on ${base.name}.`);
 layout.placementSockets={pallets:pallets.map(p=>({...p,kind:"pallet"})),windows:windows.map(p=>({...p,kind:"window"})),generators:floor.map(p=>({...p,kind:"generator"})),hooks:floor.map(p=>({...p,kind:"hook"}))};
 const blockedLockers=new Set(layout.lockers.map(p=>id(p.x,p.y)));
 const hookCoverage=measureHookCoverage(finalMap,layout.hooks,blockedLockers);
 layout.mapMetrics={hookMeanWalkTiles:hookCoverage.mean,hookP95WalkTiles:hookCoverage.p95,hookMaxWalkTiles:hookCoverage.max,objectiveSectorCoverage:coverage(generators.concat(layout.gates.map(g=>({x:g.x===0?1:MAP_W-2,y:g.y}))),),loopSectorCoverage:coverage(layout.loopTiles.map(p=>({x:p.x+p.w/2,y:p.y+p.h/2}))),chaseBudgetScore:Math.round(100*coverage(layout.pallets.concat(layout.windows))/9),chaseMaxBypassTiles:Math.max(...layout.pallets.concat(layout.windows).map(p=>measureResourceBypass(finalMap,p,blockedLockers))),chaseResourceSectorCoverage:coverage(layout.pallets.concat(layout.windows))};
 return layout;
}
