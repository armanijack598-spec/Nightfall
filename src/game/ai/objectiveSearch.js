import { TILE } from "../config";
import { tileCenter } from "../navigation";

function nearestFloor(map,tx,ty,opts){
  for(let r=0;r<=4;r++)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
    if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;
    const x=tx+dx,y=ty+dy;
    if(x<1||y<1||x>=map.width-1||y>=map.height-1)continue;
    if(!map.isBlockedTile(x,y,opts))return tileCenter(x,y);
  }
  return null;
}

function getPoints(game,channel,sideFilter,opts){
  const width=game.map.width,height=game.map.height;
  if(channel==="gates"){
    const points=[],worldW=game.worldW||width*TILE;
    for(const side of ["left","right"]){
      if(sideFilter&&side!==sideFilter)continue;
      const authored=game.layout?.gateSpawnSockets?.[side];
      const ys=Array.isArray(authored)&&authored.length?authored:Array.from({length:Math.ceil((height-10)/4)},(_,i)=>5+i*4).filter(y=>y<height-5);
      for(const ty of ys)points.push({id:`${side}:${ty}`,side,x:side==="left"?52:worldW-52,y:(ty+1)*TILE});
    }
    return points;
  }
  const points=[],used=new Set();
  for(let ty=6;ty<height-6;ty+=7)for(let tx=6;tx<width-6;tx+=7){
    const p=nearestFloor(game.map,tx,ty,opts);if(!p)continue;
    const id=`${Math.round(p.x/TILE)}:${Math.round(p.y/TILE)}`;
    if(used.has(id))continue;used.add(id);points.push({id,x:p.x,y:p.y});
  }
  return points;
}

export function nextSearchPoint(game,actor,ai,channel,sideFilter=null,opts=game.getPathOpts()){
  ai.searchPointSets=ai.searchPointSets||{};ai.searchVisited=ai.searchVisited||{};
  const key=channel+":"+(sideFilter||"all");
  if(!ai.searchPointSets[key])ai.searchPointSets[key]=getPoints(game,channel,sideFilter,opts);
  const points=ai.searchPointSets[key];
  if(!points.length)return tileCenter(Math.floor(actor.x/TILE),Math.floor(actor.y/TILE));
  const visited=ai.searchVisited[key]||(ai.searchVisited[key]={});
  let remaining=points.filter(p=>!visited[p.id]);
  if(!remaining.length){ai.searchVisited[key]={};remaining=points;}
  if(channel==="generators"&&actor.kind==="survivor"){
    const claimed=new Set((game.survivors||[]).filter(other=>other!==actor&&other.ai?.action==="search_generator"&&other.ai.generatorSearchPoint).map(other=>other.ai.generatorSearchPoint.id));
    const unclaimed=remaining.filter(p=>!claimed.has(p.id));if(unclaimed.length)remaining=unclaimed;
  }
  return remaining.sort((a,b)=>Math.hypot(actor.x-a.x,actor.y-a.y)-Math.hypot(actor.x-b.x,actor.y-b.y))[0];
}

export function markSearchPoint(ai,channel,point,sideFilter=null){
  if(!point)return;
  ai.searchVisited=ai.searchVisited||{};
  const key=channel+":"+(sideFilter||"all");
  ai.searchVisited[key]=ai.searchVisited[key]||{};
  ai.searchVisited[key][point.id]=true;
}
export function markSearchPoint(ai,channel,point,sideFilter=null){
  if(!point)return;
  ai.searchVisited=ai.searchVisited||{};
  const key=channel+":"+(sideFilter||"all");
  ai.searchVisited[key]=ai.searchVisited[key]||{};
  ai.searchVisited[key][point.id]=true;
}
