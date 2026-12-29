// Original, resolution-independent top-down character art. Poses are sampled
// from the simulation clock: pausing, replaying, and changing FPS cannot advance them.
export const clamp01 = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
export const smooth = v => { const p = clamp01(v); return p*p*(3-2*p); };
export const actionProgress = a => a ? clamp01((a.timer ?? a.t ?? 0) / Math.max(.001,a.duration || 1)) : 0;
export const eventProgress = (a,time) => a ? clamp01((time-a.startedAt)/Math.max(.001,a.duration||1)) : 1;
const TAU = Math.PI*2;
const angleTo = (x,y,target,fallback) => target && Math.hypot(target.x-x,target.y-y)>1 ? Math.atan2(target.y-y,target.x-x) : fallback;
const find = (arr,id) => id && arr?.find(a=>a.id===id);
const speedOf = actor => Math.hypot(actor.vx||0,actor.vy||0);
const swayOf = (time,actor) => Math.sin(time*2.6+(actor.x+actor.y)*.013);
const phaseOf = (time,actor,rate) => Math.sin(time*rate+(actor.x+actor.y)*.021);

export function survivorActivity(game,s) {
  const time=game.time;
  if (s.status==="escaped" || s.status==="sacrificed") return {kind:"hidden"};
  const event=s.visualAction, ep=eventProgress(event,time);
  if (s.status==="hooked") return {kind:"hooked",progress:clamp01(1-((s.hookAnimationUntil||0)-time)/.85)};
  if (s.status==="carried") return {kind:"carried",progress:event?.type==="pickup"?ep:1,event:event?.type==="pickup"?event:null};
  if (s.status==="downed") return event?.type==="knockdown"&&ep<1?{kind:"fall",progress:ep,event}:{kind:s.hatchInteracting?"crawl":s.recovering?"recover":"crawl"};
  if (time<(s.pinnedUntil||0)) return {kind:"pinned"};
  if (event?.type==="locker_enter" && s.inLockerId && ep<1) return {kind:"locker_enter",progress:ep,event};
  if (s.inLockerId) return {kind:"hidden"};
  if (s.vault) return {kind:"vault",progress:actionProgress(s.vault),event:s.vault};
  if (event?.type==="locker_exit" && ep<1) return {kind:"locker_exit",progress:ep,event};
  if (event?.type==="unhook" && ep<1) return {kind:"unhook",progress:ep,event};
  if (event?.type==="flinch" && ep<1) return {kind:"flinch",progress:ep,event};
  if (event?.type==="pallet_drop" && ep<1) return {kind:"pallet_drop",progress:ep,target:find(game.pallets,event.targetId)};
  const tasks=[
    ["repair",game.generators,s.repairTargetId],["rescue",game.survivors,s.rescueTargetId],
    ["revive",game.survivors,s.reviveTargetId],["heal",game.survivors,s.healingTargetId],
    ["gate",game.gates,s.openingGateId],["cleanse",game.totems,s.totemTargetId],
    ["sabotage",game.hooks,s.sabotageTargetId]
  ];
  for (const [kind,list,id] of tasks) {
    const target=find(list,id);
    if (target) return {kind,target};
  }
  if (s.removingImplant) return {kind:"station",target:game.removalBoxes?.find(b=>Math.hypot(b.x-s.x,b.y-s.y)<56 && !s.implantSearched?.includes(b.id))};
  if (s.hatchInteracting) return {kind:"hatch",target:game.hatch};
  if (s.selfHealing) return {kind:"self_heal"};
  return {kind:speedOf(s)>8?(s.wasRunning||speedOf(s)>106?"run":"walk"):"idle"};
}

export function sampleSurvivorPose(game,s) {
  const a=survivorActivity(game,s), t=game.time, kind=a.kind;
  let x=s.x,y=s.y,angle=angleTo(x,y,a.target,s.facing||0), alpha=1;
  let step=0, arm=0,bob=0,reach=0,stretch=1,flatten=1,roll=0;
  const p=a.progress||0, wave=swayOf(t,s);
  if (kind==="walk"||kind==="run") {
    const running=kind==="run", gait=phaseOf(t,s,running?17:12);
    step=gait*(running?5.6:3.7);
    if(s.status==="injured"){step*=.73;roll=Math.sin(t*8)*.09;bob=-Math.abs(gait)*.7;}
    else bob=-Math.abs(gait)*(running?1.3:.8);
    arm=-gait*(running?4.2:2.7); reach=running?1.6:0;
  } else if (kind==="vault") {
    angle=Math.atan2(a.event.toY-a.event.fromY,a.event.toX-a.event.fromX);
    const lift=Math.sin(p*Math.PI); bob=-lift*5; stretch=1+lift*.22; flatten=1-lift*.18;
    reach=7*lift; step=4*Math.sin(p*TAU); arm=3*lift;
  } else if (kind==="fall") {
    const q=smooth(p);stretch=1+.18*q;flatten=1-.40*q;roll=Math.sin(p*Math.PI)*.25;
    if(a.event?.fromX!=null){x=a.event.fromX+(s.x-a.event.fromX)*q;y=a.event.fromY+(s.y-a.event.fromY)*q;}
    bob=-Math.sin(p*Math.PI)*2;reach=4*q;step=2*Math.sin(p*Math.PI);
  } else if (kind==="flinch") {
    const q=Math.sin(p*Math.PI);roll=.16*q;flatten=1-.12*q;reach=-3*q;arm=q*2;bob=-q;
  } else if (kind==="crawl"||kind==="recover") {
    stretch=1.18;flatten=.60;bob=0;
    const crawl=speedOf(s)>5?phaseOf(t,s,9):wave*.4;
    step=crawl*3.1;arm=crawl*3.2;reach=4;
    if (kind==="recover") { reach=1.5; arm=wave*1.5; }
  } else if (kind==="hooked") {
    angle=-Math.PI/2; stretch=1.02;flatten=.84;
    bob=-Math.sin(p*Math.PI)*4; roll=wave*.08+Math.sin(t*15)*(s.selfUnhookAnimation||0)*.12;
    step=wave*.7;arm=wave*.8;reach=1;
  } else if (kind==="carried") {
    const k=game.killer;
    angle=(k?.facing||0)+Math.PI/2; bob=-5+wave*.6; stretch=1.12; flatten=.72;
    // Draw across the carrier's shoulder without changing the authoritative position.
    if(k?.carryingId===s.id){x=k.x+Math.cos(k.facing||0)*-3-Math.sin(k.facing||0)*9;y=k.y+Math.sin(k.facing||0)*-3+Math.cos(k.facing||0)*9;}
    if(a.event && p<1){const q=smooth(p);x=a.event.fromX+(x-a.event.fromX)*q;y=a.event.fromY+(y-a.event.fromY)*q;bob*=q;flatten=.60+.12*q;}
    roll=Math.sin(t*12)*Math.min(1,s.wiggle||0)*.20; step=wave*1.1;arm=-wave*1.2;
  } else if (kind==="locker_enter"||kind==="locker_exit"||kind==="unhook") {
    const e=a.event, q=smooth(p);
    x=e.fromX+(s.x-e.fromX)*q; y=e.fromY+(s.y-e.fromY)*q;
    angle=angleTo(e.fromX,e.fromY,s,s.facing||0);
    alpha=kind==="locker_enter"?1-q:kind==="locker_exit"?.25+.75*q:1;
    flatten=.85+.15*(kind==="locker_enter"?1-q:q);
    step=Math.sin(p*TAU)*2; reach=2*Math.sin(p*Math.PI);
  } else if (kind==="pinned") {
    flatten=.77; stretch=.90; roll=wave*.09;reach=-1;arm=phaseOf(t,s,14)*1.2;
  } else if (kind==="pallet_drop") {
    reach=7*Math.sin(p*Math.PI);arm=2;flatten=.88+.12*p;bob=-2*Math.sin(p*Math.PI);
  } else if (kind!=="idle"&&kind!=="hidden") {
    const rate=kind==="repair"?18:kind==="sabotage"?15:kind==="gate"?6:10;
    const pulse=phaseOf(t,s,rate);
    reach=kind==="self_heal"?-1:4.5+pulse*1.6;
    arm=pulse*2.6;flatten=kind==="revive"||kind==="cleanse"||kind==="hatch"||kind==="self_heal"?.82:.94;
    bob=-.6+wave*.35;
  } else { bob=wave*.45;flatten=1+wave*.025;arm=wave*.5; }
  return {...a,x,y,angle:angle+roll,alpha,step,arm,bob,reach,stretch,flatten,workPulse:arm};
}

export function sampleKillerPose(game,k) {
  const t=game.time, action=k.action, ab=k.abilityState, atk=k.attack;
  let angle=k.facing||0,kind="idle",p=0,step=0,arm=0,reach=0,bob=0,stretch=1,flatten=1,turn=0;
  let target=null;
  if(k.status==="stunned") {
    kind="stunned";flatten=.82;turn=Math.sin(t*16)*.15;arm=2;
  } else if(k.vault) {
    kind="vault";p=actionProgress(k.vault);angle=Math.atan2(k.vault.toY-k.vault.fromY,k.vault.toX-k.vault.fromX);
    bob=-Math.sin(p*Math.PI)*6;stretch=1.18;flatten=.83;reach=7*Math.sin(p*Math.PI);arm=3;
  } else if(action) {
    kind=action.type;p=actionProgress(action);
    target=kind==="hook"?find(game.hooks,action.hookId):kind==="pickup"?find(game.survivors,action.survivorId):kind==="break_pallet"?find(game.pallets,action.palletId):kind==="kick_gen"?find(game.generators,action.genId):kind==="open_locker"?find(game.lockers,action.lockerId):kind==="close_hatch"?game.hatch:null;
    angle=angleTo(k.x,k.y,target,angle);
    const push=Math.sin(p*Math.PI), impact=Math.sin(p*Math.PI*2);
    reach=kind==="hook"?8*push:kind==="kick_gen"?3*push:6*push;
    arm=kind==="break_pallet"?impact*4:2*push;
    flatten=kind==="pickup"||kind==="place_trap"?.77+.23*(1-push):1-.12*push;
    bob=kind==="hook"?-push*3:0;step=kind==="kick_gen"?push*8:0;
  } else if(ab?.type==="lunge") {
    kind=ab.phase==="windup"?"rush_windup":"rush_dash";angle=Math.atan2(ab.dirY,ab.dirX);
    if(kind==="rush_windup"){flatten=.82;reach=-5;arm=-4;turn=-.12;}
    else {stretch=1.25;flatten=.81;reach=6;arm=ab.mobilityOnly?-4:5;step=5*phaseOf(t,k,22);bob=-1;}
  } else if(k.type==="infector"&&(game.sporeStream||k.sporeWindup>0)){
    kind=game.sporeStream?"spray":"charge";reach=kind==="spray"?7:4;arm=kind==="spray"?phaseOf(t,k,20):0;flatten=.94;
  } else if(atk?.phase==="windup") {
    kind="attack_windup";p=clamp01(1-atk.timer/(game.killerDef.attackWindup*(k.mods?.attackWindupMult||1)));
    angle=Math.atan2(atk.dirY,atk.dirX); arm=-4-5*p;reach=-3-5*p;turn=-.18*p;flatten=.9;
  } else if(atk?.phase==="recover") {
    kind="attack_recover";p=clamp01(1-atk.timer/Math.max(.01,atk.recoveryDuration||1));
    const follow=1-smooth(p/.32);
    if(atk.recoveryKind==="mobility"){kind="rush_recover";stretch=1+.15*follow;flatten=1-.15*follow;reach=-2*follow;arm=-3*follow;}
    else {reach=11*follow;arm=7*follow;turn=.23*follow;}
  } else {
    const speed=speedOf(k);kind=k.carryingId?"carry":speed>8?"walk":"idle";
    if(speed>8){step=phaseOf(t,k,13)*(k.carryingId?3:4.5);arm=-step*.6;bob=-Math.abs(step)*.20;}
    else {bob=swayOf(t,k)*.45;arm=swayOf(t,k)*.5;}
    if(k.carryingId){reach=1;arm=1;flatten=.94;}
  }
  return {kind,x:k.x,y:k.y,angle:angle+turn,progress:p,target,step,arm,reach,bob,stretch,flatten,alpha:1};
}

const SKINS = {
  cautious:{hair:"#40332a",skin:"#e9b995",trim:"#8bd7ee",pants:"#253846",pack:"#52666a"},
  aggressive:{hair:"#231a26",skin:"#bc825d",trim:"#ffb5a0",pants:"#422b35",pack:"#3e313c"},
  objective:{hair:"#a77d45",skin:"#edc2a1",trim:"#b7efc7",pants:"#283b40",pack:"#45675d"},
  team:{hair:"#4b332e",skin:"#c98c68",trim:"#efc5fc",pants:"#3a3347",pack:"#6a5875"},
  player:{hair:"#312d30",skin:"#dca580",trim:"#e0f2fe",pants:"#293446",pack:"#53677e"},
};
function ellipse(ctx,x,y,rx,ry,color,stroke=null,weight=1){
  ctx.beginPath();ctx.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,0,TAU);ctx.fillStyle=color;ctx.fill();
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=weight;ctx.stroke();}
}
function polygon(ctx,points,fill,stroke=null,weight=1){
  ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);ctx.closePath();
  ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=weight;ctx.stroke();}
}
function limb(ctx,points,fill,outline,width){
  ctx.lineCap="round";ctx.lineJoin="round";ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);
  ctx.strokeStyle=outline;ctx.lineWidth=width+1.9;ctx.stroke();ctx.strokeStyle=fill;ctx.lineWidth=width;ctx.stroke();
}
function plate(ctx,x,y,w,h,color){
  ctx.fillStyle="#10161e";ctx.fillRect(x-.7,y-.7,w+1.4,h+1.4);ctx.fillStyle=color;ctx.fillRect(x,y,w,h);
  ctx.fillStyle="rgba(255,255,255,.16)";ctx.fillRect(x,y,w,.8);
}
function actorTransform(ctx,p,r,base){
  ctx.translate(p.x,p.y+p.bob);ctx.rotate(p.angle);ctx.scale(p.stretch*r/base,p.flatten*r/base);
  ctx.globalAlpha*=p.alpha;
}

export function drawSurvivorBody(ctx,s,p){
  if(p.kind==="hidden"||p.alpha<=0)return;
  ctx.save();actorTransform(ctx,p,s.radius||11,11);
  const skin=SKINS[s.isPlayer?"player":s.archetype?.id]||SKINS.player, cloth=s.color||"#7b9bb9";
  const outline="#101720", prone=p.kind==="crawl"||p.kind==="recover"||p.kind==="carried", hooked=p.kind==="hooked";
  // Boots and bent knees, with mirrored gait. Body stays on the actor's gameplay center.
  for(const side of [-1,1]){
    const stride=p.step*side, hip=[-5,side*4.4], knee=[-9+stride*.40,side*5.4], foot=[-14+stride,side*5.9];
    limb(ctx,[hip,knee,foot],skin.pants,outline,4.7);
    ellipse(ctx,foot[0]-.7,foot[1],3.8,2.6,"#141d27","#071018",.8);
    ctx.fillStyle="#56606a";ctx.fillRect(foot[0]-2.8,foot[1]-1.8,2.7,.8);
  }
  // Shouldered jacket, waist and rear utility pack.
  polygon(ctx,[[-9,-6],[-4,-9],[3,-8.8],[7,-5.4],[7,5.4],[3,8.8],[-4,9],[-9,6]],cloth,outline,1.8);
  ellipse(ctx,-5.4,0,4.7,6.1,skin.pack,outline,1);
  plate(ctx,-8.4,-3.7,5.2,7.4,skin.pack);
  ctx.strokeStyle=skin.trim;ctx.globalAlpha*=.75;ctx.lineWidth=1.2;
  ctx.beginPath();ctx.moveTo(-7,-5.1);ctx.lineTo(3,-5.9);ctx.moveTo(-7,5.1);ctx.lineTo(3,5.9);ctx.stroke();ctx.globalAlpha/=.75;
  // Arms, hands and task-specific gestures.
  for(const side of [-1,1]){
    const swing=p.arm*side, extension=p.reach;
    const shoulder=[2,side*7.5], elbow=[1+extension*.62+swing,side*(10.7-(prone?1:0))],
      hand=[5+extension+swing,side*(hooked?6:9.3)];
    limb(ctx,[shoulder,elbow,hand],cloth,outline,4.5);
    ellipse(ctx,hand[0]+.6,hand[1],2.6,2.35,skin.skin,outline,.7);
    if(p.kind==="repair"||p.kind==="sabotage"){
      limb(ctx,[hand,[hand[0]+4,hand[1]-side*1.1]],"#d9c7a2",outline,1.6);
    }
    if(p.kind==="heal"||p.kind==="revive"||p.kind==="self_heal")plate(ctx,hand[0],hand[1]-1.2,3.8,2.4,"#d6e8d9");
  }
  // Head & hair: directional face highlight makes orientation legible without a triangle marker.
  ellipse(ctx,7.0,0,5.5,4.9,skin.skin,outline,1.3);
  ellipse(ctx,5.4,0,4.1,4.6,skin.hair);
  if(s.archetype?.id==="cautious") ellipse(ctx,4.2,0,4.8,5.3,cloth,outline,1);
  else if(s.archetype?.id==="objective") {ellipse(ctx,3.1,-2.6,2.4,2.3,skin.hair,outline,.6);ellipse(ctx,3.1,2.6,2.4,2.3,skin.hair,outline,.6);}
  else if(s.archetype?.id==="aggressive") {ctx.fillStyle=skin.trim;ctx.fillRect(5.6,-4.4,1.3,8.8);}
  else if(s.archetype?.id==="team")ellipse(ctx,2.9,0,3.4,3.3,skin.hair,outline,.7);
  ellipse(ctx,10.2,0,1.7,2.9,skin.skin);
  ctx.fillStyle="rgba(255,255,255,.33)";ctx.fillRect(8.4,-2.8,1.3,1.6);
  if(s.status==="injured") { // Non-graphic repair patch indicates the injured state.
    plate(ctx,-2.7,5.4,4.8,2.2,"#ded2bd");
  }
  ctx.restore();
}

export function drawKillerBody(ctx,k,p){
  ctx.save();actorTransform(ctx,p,k.radius||12,12);
  const type=k.type, stalker=type==="stalker", trapper=type==="trapper", infector=type==="infector";
  const outline="#080e17", coat=stalker?"#3d273c":trapper?"#795134":"#354942";
  const armor=stalker?"#673b4a":trapper?"#ab8157":"#587b5c";
  const accent=stalker?"#ffa0a5":trapper?"#ffd17a":"#b6f58b";
  for(const side of [-1,1]){
    const stride=p.step*side, hip=[-5,side*5.4],foot=[-15+stride,side*7.1];
    limb(ctx,[hip,[-10+stride*.42,side*6.2],foot],coat,outline,6.4);
    ellipse(ctx,foot[0]-1,foot[1],4.2,3.6,"#17212b",outline,1.1);
    ctx.fillStyle=armor;ctx.fillRect(foot[0]-2.6,foot[1]-2.4,3.1,1.4);
  }
  if(stalker) {
    // Tapered torn mantle, an angular silhouette recognizable even at low zoom.
    polygon(ctx,[[-19,-11],[-9,-10],[-5,-12],[5,-9],[7,0],[5,9],[-5,12],[-9,10],[-19,11],[-14,4],[-20,0],[-14,-4]],coat,outline,1.7);
    polygon(ctx,[[-14,-8],[-5,-9],[4,-7],[4,7],[-5,9],[-14,8],[-10,0]],"#4c3043");
    ctx.strokeStyle="#a46c7e";ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(-12,-8);ctx.lineTo(-4,-10);ctx.lineTo(4,-7);
    ctx.moveTo(-12,8);ctx.lineTo(-4,10);ctx.lineTo(4,7);ctx.stroke();
    for(const side of [-1,1])polygon(ctx,[[-4,side*7],[3,side*10],[7,side*6],[2,side*4]],armor,outline,.8);
  } else if(trapper) {
    polygon(ctx,[[-10,-10],[-4,-13],[5,-12],[9,-8],[9,8],[5,12],[-4,13],[-10,10]],coat,outline,1.7);
    for(const side of [-1,1]){
      polygon(ctx,[[-3,side*7],[-1,side*13],[7,side*13],[9,side*8]],armor,outline,1.2);
      plate(ctx,-6,side*5-2,5.5,4,"#baa27a");
    }
    plate(ctx,-10,-3.6,5,7.2,"#372f2d");
  } else {
    polygon(ctx,[[-10,-10],[-3,-12],[6,-9],[9,-4],[9,4],[6,9],[-3,12],[-10,10]],coat,outline,1.7);
    for(const side of [-1,1]){
      ellipse(ctx,-6,side*7.2,6,3.4,"#29352c",outline,1);
      plate(ctx,-10,side*7.2-2,7.2,4,armor);
      plate(ctx,-9,side*7.2-.7,5.4,1.4,accent);
      plate(ctx,0,side*8.5-1,3.7,2,"#93b083");
      limb(ctx,[[-4,side*7],[1,side*9],[6,side*7]],"#6b9c61",outline,1.4);
    }
  }
  // Arms anticipate and follow through; both hands support a carried teammate.
  for(const side of [-1,1]){
    const sw=p.arm*side, extend=p.reach*(side===1?1:.65);
    const hand=[7+extend+sw,side*10.5], elbow=[1+extend*.57+sw*.70,side*13.1];
    limb(ctx,[[3,side*8],elbow,hand],coat,outline,6.2);
    ellipse(ctx,hand[0],hand[1],3.5,3,armor,outline,1);
    if(side===1 && (p.kind==="attack_windup"||p.kind==="attack_recover"||p.kind==="rush_dash")){
      // Stylized fantasy energy sweep rather than a realistic weapon model.
      polygon(ctx,[[hand[0]-1,hand[1]-2],[hand[0]+10,hand[1]-1],[hand[0]+4,hand[1]+3]],accent,outline,1);
    }
    if(infector&&side===1){plate(ctx,hand[0]-1,hand[1]-2.5,7,5,"#647f67");plate(ctx,hand[0]+5,hand[1]-1.5,2.1,3,accent);}
  }
  ellipse(ctx,6.9,0,6.6,6.1,outline);
  if(stalker){
    polygon(ctx,[[2,-5],[9,-5.8],[13,0],[9,5.8],[2,5]],"#d1c9bc","#22202a",1);
    polygon(ctx,[[7,-4.7],[11,-2.8],[12,0],[11,2.8],[7,4.7],[8,0]],"#6d6871");
    for(const side of [-1,1])plate(ctx,9.4,side*2.6-1.1,2.4,2.2,accent);
  }else if(trapper){
    polygon(ctx,[[1,-5],[8,-6],[13,-3],[13,3],[8,6],[1,5]],"#73635b","#1e2228",1.1);
    plate(ctx,9.2,-4.1,3.3,8.2,"#272c34");
    for(const side of [-1,1])plate(ctx,10,side*2.2-.7,2.5,1.4,accent);
  }else{
    ellipse(ctx,6.5,0,6.1,5.7,"#55705b",outline,1);
    ellipse(ctx,9.6,0,3.7,4.5,"#162b28",outline,.8);
    for(const side of [-1,1])ellipse(ctx,10.2,side*2,1.9,1.4,accent);
    plate(ctx,11,-1.1,3,2.2,"#577d58");
  }
  ctx.restore();
}
