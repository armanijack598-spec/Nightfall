import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "vite";
import { performance } from "node:perf_hooks";

// Runs without new native dependencies in CI. If a native Canvas is already
// installed, use it too to catch real rasterization errors and inspect pixels.
const require=createRequire(import.meta.url);
let native;
try { if(!process.env.NIGHTFALL_RECORDING_CANVAS) native=require("@napi-rs/canvas"); } catch {}
const nativeOutput=process.env.NIGHTFALL_VISUAL_PREVIEWS;
const sizes=[];
function recordingCanvas(width,height){
  const state={depth:0,ops:0,images:0,globalAlpha:1};
  const stack=[];
  const grad={addColorStop(t){assert.ok(Number.isFinite(t)&&t>=0&&t<=1);}};
  const ctx=new Proxy(state,{
    get(target,key){
      if(key in target)return target[key];
      if(key==="createLinearGradient"||key==="createRadialGradient")return (...args)=>{assert.ok(args.every(Number.isFinite));return grad;};
      if(key==="measureText")return text=>({width:String(text).length*5});
      if(key==="save")return ()=>{stack.push(target.globalAlpha);target.depth++;target.ops++;};
      if(key==="restore")return ()=>{assert.ok(--target.depth>=0,"Canvas restore without save");target.globalAlpha=stack.pop();target.ops++;};
      if(key==="drawImage")return (img,...args)=>{assert.ok(img?.width>0&&img?.height>0);assert.ok(args.every(Number.isFinite));target.images++;target.ops++;};
      return (...args)=>{for(const n of args)if(typeof n==="number")assert.ok(Number.isFinite(n),`non-finite Canvas argument in ${String(key)}`);target.ops++;};
    },
    set(target,key,value){if(key==="globalAlpha")assert.ok(Number.isFinite(value)&&value>=0&&value<=1.000001);target[key]=value;return true;}
  });
  return {width,height,getContext:()=>ctx,_state:state};
}
function makeCanvas(w=300,h=150){
  const c=native?native.createCanvas(w,h):recordingCanvas(w,h);
  c.getBoundingClientRect=()=>({width:w,height:h});
  sizes.push(c);
  return c;
}
globalThis.navigator ||= {userAgent:"Nightfall visual regression"};
globalThis.window ||= {devicePixelRatio:1,addEventListener(){},removeEventListener(){}};
globalThis.document ||= {createElement(tag){assert.equal(tag,"canvas");return makeCanvas();}};
if(nativeOutput&&native)mkdirSync(nativeOutput,{recursive:true});
const vite=await createServer({configFile:"./vite.config.js",optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true},appType:"custom"});
const games=[];
try{
  const {Game}=await vite.ssrLoadModule("/src/game/Game.js");
  const {Input}=await vite.ssrLoadModule("/src/game/input.js");
  const I=await vite.ssrLoadModule("/src/game/interactions.js");
  const {sampleSurvivorPose:sv,sampleKillerPose:kill,drawSurvivorBody,drawKillerBody}=await vite.ssrLoadModule("/src/game/characterArt.js");
  const {ARENA_MATERIALS,buildMaterialAtlas}=await vite.ssrLoadModule("/src/game/arenaArt.js");
  const {createTrap}=await vite.ssrLoadModule("/src/game/entities.js");
  const {computeModifiers}=await vite.ssrLoadModule("/src/game/perks.js");
  const visible=()=>true;
  function gameFor(mapId,killerType="stalker"){
    const canvas=makeCanvas(1024,640);
    const g=new Game({canvas,config:{mode:"survivor",killerType,mapId,perks:[],addons:[],killerAddons:[]},
      input:new Input(),audio:new Proxy({}, {get:(_,key)=>key==="ctx"||key==="ambientNodes"?null:()=>{}}),settings:{sound:false,debug:false},onSnapshot:()=>{},onEnd:()=>{}});
    games.push(g);g.time=20;g.cheats.revealAll=true;g.cheats.revealSurvivors=true;
    g.killer.mods=computeModifiers([]);
    for(const s of g.survivors){s.mods=computeModifiers([]);s.status="healthy";I.clearSurvivorWork(s);}
    return g;
  }
  const elapsed=[];
  for(const id of Object.keys(ARENA_MATERIALS)){
    const start=performance.now(),g=gameFor(id,id.includes("broken")?"trapper":id.includes("hollow")?"infector":"stalker");
    const r=g.renderer, s=g.playerSurvivor, k=g.killer;
    assert.equal(r.bg.width,g.worldW);assert.equal(r.bg.height,g.worldH);
    const gen=g.generators[0], [b,c,d]=g.survivors.filter(v=>v!==s);
    // Render several different activities and real map resources on one complete frame.
    Object.assign(s,{x:gen.x-30,y:gen.y,repairTargetId:gen.id});
    Object.assign(b,{x:gen.x+35,y:gen.y+20,vx:120,wasRunning:true});
    Object.assign(c,{x:gen.x-30,y:gen.y-50,status:"downed",recovering:true,recoverProgress:.4});
    Object.assign(d,{x:gen.x+74,y:gen.y-50,status:"injured",selfHealing:true,healProgress:.5});
    Object.assign(k,{x:gen.x+69,y:gen.y+56});
    gen.progress=53;gen.repairingIds=[s.id];
    r.render();
    elapsed.push(Math.round(performance.now()-start));
    if(native&&nativeOutput)writeFileSync(`${nativeOutput}/${id}.png`,r.canvas.toBuffer("image/png"));
    // Every authored map has cached swatches: render twice without rebuilding.
    const background=r.bg;r.render();assert.equal(r.bg,background);
    if(!native){assert.equal(r.ctx.depth,0,"full renderer must balance save/restore");assert.ok(r.ctx.images>0);}
  }
  const g=games[0], s=g.playerSurvivor, [b]=g.survivors.filter(v=>v!==s), k=g.killer,r=g.renderer;
  I.clearSurvivorWork(s);s.status="healthy";s.vx=0;s.vy=0;
  const idle=sv(g,s);assert.equal(idle.kind,"idle");assert.deepEqual(idle,sv(g,s),"same simulation instant must produce same pose");
  s.vx=120;s.wasRunning=true;assert.equal(sv(g,s).kind,"run");
  const run=sv(g,s);g.time+=.1;assert.notEqual(sv(g,s).step,run.step);
  s.vx=0;s.wasRunning=false;
  s.hitProtectionUntil=0;s.status="injured";
  assert.equal(I.applyHit(g,k,s,true),true);assert.equal(sv(g,s).kind,"fall");
  g.time+=.16;assert.ok(sv(g,s).flatten<1);
  g.time+=.2;assert.equal(sv(g,s).kind,"crawl");
  s.status="healthy";s.visualAction=null;I.clearSurvivorWork(s);
  const gen=g.generators[0];
  for(const [field,target,kind] of [
    ["repairTargetId",gen,"repair"],["rescueTargetId",b,"rescue"],["reviveTargetId",b,"revive"],["healingTargetId",b,"heal"],
    ["openingGateId",g.gates[0],"gate"],["totemTargetId",g.totems[0],"cleanse"],["sabotageTargetId",g.hooks[0],"sabotage"]]){
      I.clearSurvivorWork(s);s[field]=target.id;
      const pose=sv(g,s);assert.equal(pose.kind,kind);assert.equal(pose.target,target);
      drawSurvivorBody(r.ctx,s,pose);
    }
  I.clearSurvivorWork(s);s.selfHealing=true;assert.equal(sv(g,s).kind,"self_heal");I.clearSurvivorWork(s);
  s.status="downed";s.recovering=true;assert.equal(sv(g,s).kind,"recover");
  s.status="healthy";s.pinnedUntil=g.time+1;assert.equal(sv(g,s).kind,"pinned");s.pinnedUntil=0;
  const w=g.windows[0];
  Object.assign(s,{x:w.x+(w.axis==="v"?0:-26),y:w.y+(w.axis==="v"?-26:0),recovering:false});
  assert.equal(I.startVault(g,s,"window",w),true);
  I.updateVault(g,s,s.vault.duration*.5);assert.equal(sv(g,s).kind,"vault");assert.ok(sv(g,s).bob<0);
  I.updateVault(g,s,s.vault.duration);assert.equal(s.vault,null);
  const locker=g.lockers[0];Object.assign(s,{x:locker.x-20,y:locker.y});
  assert.equal(I.enterLocker(g,s,locker),true);assert.equal(sv(g,s).kind,"locker_enter");
  const atStart=sv(g,s);g.time+=.21;const entering=sv(g,s);assert.ok(entering.alpha<atStart.alpha&&entering.alpha>0);
  g.time+=.22;assert.equal(sv(g,s).kind,"hidden");
  I.exitLocker(g,s,true);assert.equal(sv(g,s).kind,"locker_exit");
  g.time+=.43;assert.notEqual(sv(g,s).kind,"locker_exit");
  const pallet=g.pallets.find(p=>p.state==="up");Object.assign(s,{x:pallet.x+10,y:pallet.y});
  assert.equal(g.dropPallet(s,pallet),true);assert.equal(sv(g,s).kind,"pallet_drop");assert.equal(pallet.animState.type,"drop");
  r._drawPallets(r.ctx,g,visible);g.time+=.30;I.breakPalletInstant(g,k,pallet);r._drawPallets(r.ctx,g,visible);
  assert.equal(pallet.animState.type,"break");
  // Carry, hook, release are observed using the existing game transitions.
  k.status="idle";s.status="downed";I.startCarry(g,k,s);assert.equal(sv(g,s).kind,"carried");
  const h=g.hooks[0];I.hookSurvivor(g,k,s,h);assert.equal(sv(g,s).kind,"hooked");
  I.rescueSurvivor(g,b,s);assert.equal(sv(g,s).kind,"unhook");
  g.time+=.4;assert.notEqual(sv(g,s).kind,"unhook");
  // All timed killer poses are finite and distinct; visual sampling never mutates actor state.
  const timed={pickup:{survivorId:s.id},hook:{hookId:h.id},break_pallet:{palletId:g.pallets[1].id},kick_gen:{genId:gen.id},open_locker:{lockerId:locker.id},place_trap:{},close_hatch:{}};
  for(const [type,data] of Object.entries(timed)){
    k.action={type,timer:.2,duration:.6,...data};const before=JSON.stringify(k.action);
    const pose=kill(g,k);assert.equal(pose.kind,type);assert.ok(Number.isFinite(pose.angle));assert.equal(JSON.stringify(k.action),before);
    drawKillerBody(r.ctx,k,pose);
  }
  k.action=null;k.attack.phase="windup";k.attack.timer=.15;k.attack.dirX=1;k.attack.dirY=0;
  assert.equal(kill(g,k).kind,"attack_windup");
  k.attack.phase="recover";k.attack.recoveryDuration=1;k.attack.timer=.95;assert.equal(kill(g,k).kind,"attack_recover");
  k.attack.recoveryKind="mobility";assert.equal(kill(g,k).kind,"rush_recover");
  k.attack.phase="ready";k.abilityState={type:"lunge",phase:"windup",dirX:1,dirY:0};assert.equal(kill(g,k).kind,"rush_windup");
  k.abilityState.phase="dash";assert.equal(kill(g,k).kind,"rush_dash");k.abilityState=null;
  const infector=games.find(x=>x.killerType==="infector");infector.killer.sporeWindup=.2;
  assert.equal(kill(infector,infector.killer).kind,"charge");infector.sporeStream={x1:0,y1:0,x2:50,y2:0,width:20,angle:0};assert.equal(kill(infector,infector.killer).kind,"spray");
  const trapper=games.find(x=>x.killerType==="trapper"),trap=createTrap(trapper.killer.x,trapper.killer.y,trapper.killer.id);
  trapper.traps.push(trap);trapper.renderer._drawTraps(trapper.renderer.ctx,trapper,visible);
  trap.triggered=true;trap.triggeredAt=trapper.time;trapper.renderer._drawTraps(trapper.renderer.ctx,trapper,visible);
  g.hatch={x:gen.x,y:gen.y,open:true};r._drawHatch(r.ctx,g,visible);
  k.action={type:"close_hatch",timer:.5,duration:.85};r._drawHatch(r.ctx,g,visible);
  k.action=null;g.hatch.open=false;g.hatch.closed=true;r._drawHatch(r.ctx,g,visible);
  const gate=g.gates[0];gate.open=true;gate.visualOpenedAt=g.time;r._drawGates(r.ctx,g,visible);g.time+=.5;r._drawGates(r.ctx,g,visible);
  // Check real bitmap variants where available; fallback recorder still exercises atlas creation.
  const atlas=buildMaterialAtlas(makeCanvas,ARENA_MATERIALS["nightfall-overgrowth"]);
  assert.equal(atlas.floor.length,8);assert.equal(atlas.wall.length,8);assert.equal(atlas.crate.length,8);
  if(native)assert.notDeepEqual(atlas.floor[0].toBuffer("image/png"),atlas.floor[1].toBuffer("image/png"));
  if(native&&nativeOutput){
    // Contact sheet makes all silhouettes and gesture stages easy to inspect at useful scale.
    const sheet=makeCanvas(960,660),c=sheet.getContext("2d");
    c.fillStyle="#1d2a2e";c.fillRect(0,0,960,660);
    c.font="15px sans-serif";c.textAlign="center";
    const poses=["idle","walk","run","repair","heal","vault","pinned","crawl","recover","carried","hooked","station"];
    for(let i=0;i<poses.length;i++){
      const x=80+(i%6)*160,y=70+Math.floor(i/6)*142;
      const actor=g.survivors[i%4];
      const temp={...actor,status:poses[i]==="crawl"||poses[i]==="recover"?"downed":"healthy"};
      const p={...idle,x:0,y:0,kind:poses[i],angle:-.75,reach:poses[i]==="repair"||poses[i]==="heal"?5:0,step:i%2?4:-2,arm:i%2?-2:2,bob:0,stretch:1,flatten:poses[i]==="crawl"||poses[i]==="carried"?.65:1,alpha:1};
      c.save();c.translate(x,y);c.scale(3.3,3.3);drawSurvivorBody(c,temp,p);c.restore();c.fillStyle="#c8d5d7";c.fillText(poses[i],x,y+53);
    }
    const ks=[games[0].killer, games.find(g=>g.killerType==="trapper").killer,infector.killer];
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){
      const x=160+i*320+(j-1)*72,y=402+j*73;
      const pose={...kill(g,ks[i]),x:0,y:0,angle:-.6,kind:["idle","attack_windup","attack_recover"][j],reach:[0,-5,9][j],arm:[0,-6,5][j],bob:0,flatten:1,stretch:1,alpha:1};
      c.save();c.translate(x,y);c.scale(2.65,2.65);drawKillerBody(c,ks[i],pose);c.restore();c.fillStyle="#c8d5d7";c.fillText(j===0?ks[i].type:["","windup","follow-through"][j],x,y+41);
    }
    writeFileSync(`${nativeOutput}/character-sheet.png`,sheet.toBuffer("image/png"));
  }
  if(!native)for(const c of sizes)assert.equal(c._state.depth,0,"Canvas save/restore must balance for every target");
  console.log(`PASS: all four authored materials; 12+ survivor poses; three killer rigs; animated props, cached camera render and clean drawing state (${native?"native Canvas":"instrumented Canvas"}, four map renders ${elapsed.join(", ")} ms)`);
}finally{
  for(const g of games)g.destroy();
  await vite.close();
}
