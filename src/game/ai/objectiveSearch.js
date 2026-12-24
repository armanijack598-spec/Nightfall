import { TILE } from "../config";
import { randomFloorNear, tileCenter } from "../navigation";

function getPoints(game, channel, sideFilter, opts) {
  const width=game.map.width, height=game.map.height;
  if(channel==="gates"){
    const points=[];
    const worldW=game.worldW||width*TILE;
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
    const p=randomFloorNear(game.map,tx,ty,3,opts);
    const id=`${Math.round(p.x/TILE)}:${Math.round(p.y/TILE)}`;
    if(used.has(id))continue;
    used.add(id);points.push({id,x:p.x,y:p.y});
  }
  return points;
}

export function nextSearchPoint(game,actor,ai,channel,sideFilter=null,opts=game.getPathOpts()){
  ai.searchPointSets=ai.searchPointSets||{};
  ai.searchVisited=ai.searchVisited||{};
  const key=channel+":"+(sideFilter||"all");
  if(!ai.searchPointSets[key])ai.searchPointSets[key]=getPoints(game,channel,sideFilter,opts);
  const points=ai.searchPointSets[key];
  if(!points.length)return tileCenter(Math.floor(actor.x/TILE),Math.floor(actor.y/TILE));
  const visited=ai.searchVisited[key]||(ai.searchVisited[key]={});
  let remaining=points.filter(p=>!visited[p.id]);
  if(!remaining.length){ai.searchVisited[key]={};remaining=points;}
  return remaining.sort((a,b)=>Math.hypot(actor.x-a.x,actor.y-a.y)-Math.hypot(actor.x-b.x,actor.y-b.y))[0];
}

export function markSearchPoint(ai,channel,point,sideFilter=null){
  if(!point)return;
  ai.searchVisited=ai.searchVisited||{};
  const key=channel+":"+(sideFilter||"all");
  ai.searchVisited[key]=ai.searchVisited[key]||{};
  ai.searchVisited[key][point.id]=true;
}
