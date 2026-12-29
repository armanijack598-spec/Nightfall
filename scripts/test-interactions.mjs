import assert from "node:assert/strict";
import { createServer } from "vite";

globalThis.navigator ||= { userAgent: "Nightfall gameplay integration tests" };
const vite = await createServer({ configFile: "./vite.config.js", optimizeDeps: { noDiscovery:true, include:[] }, server:{ middlewareMode:true }, appType:"custom" });
const games = [];
try {
  const { Game } = await vite.ssrLoadModule("/src/game/Game.js");
  const { Input } = await vite.ssrLoadModule("/src/game/input.js");
  const I = await vite.ssrLoadModule("/src/game/interactions.js");
  const { computeModifiers } = await vite.ssrLoadModule("/src/game/perks.js");
  const { createTrap } = await vite.ssrLoadModule("/src/game/entities.js");
  const { updateSurvivorAI } = await vite.ssrLoadModule("/src/game/ai/survivorAI.js");
  const { updateKillerAI } = await vite.ssrLoadModule("/src/game/ai/killerAI.js");
  const { TILE } = await vite.ssrLoadModule("/src/game/config.js");

  function make(mode="survivor",killerType="stalker",onEnd=()=>{}) {
    const game = new Game({canvas:null,config:{mode,killerType,perks:[],addons:[],killerAddons:[]},
      input:new Input(),audio:new Proxy({}, {get:(_,key)=>key==="ctx"||key==="ambientNodes"?null:()=>{}}),
      settings:{sound:false,debug:false},onSnapshot:()=>{},onEnd});
    games.push(game);
    game.time=50;
    game.killer.mods=computeModifiers([]);
    for (const s of game.survivors) {
      s.mods=computeModifiers([]);
      s.status="healthy";
      I.clearSurvivorWork(s);
    }
    return game;
  }

  function floor(game) {
    for (let y=3;y<game.map.height-3;y++) for (let x=3;x<game.map.width-5;x++) {
      if ([-1,0,1].every(dy=>[-1,0,1,2,3].every(dx=>game.map.tileAt(x+dx,y+dy)===0&&!game.map.isBlockedTile(x+dx,y+dy,game.getPathOpts())))) return {x:(x+.5)*TILE,y:(y+.5)*TILE};
    }
    throw new Error("Expected a clear gameplay area on the loaded map");
  }
  function at(actor,point,dx=0,dy=0) { Object.assign(actor,{x:point.x+dx,y:point.y+dy,vx:0,vy:0}); }

  // Actual player and bot actions must obey the same eligibility rules.
  {
    const g=make(), a=g.playerSurvivor, [b,c]=g.survivors.filter(s=>s!==a), gen=g.generators[0];
    at(a,gen); at(b,gen,15); at(c,gen,300);
    b.status="injured"; b.mods=computeModifiers(["no_mither"]);
    assert.equal(I.canHealOther(g,a,b),false);
    assert.notEqual(g.getSurvivorContext(a)?.type,"heal");
    a.healingTargetId=b.id;
    g.updateSurvivorActions(.2);
    assert.equal(a.healingTargetId,null);
    assert.equal(b.healProgress,0);
    b.mods=computeModifiers([]);
    g.applyStatusEffect(b,"broken",10);
    assert.equal(I.canHealOther(g,a,b),false);
    g.time+=11; g.updateStatusEffects(11);
    assert.equal(I.canHealOther(g,a,b),true);
    assert.equal(g.getSurvivorContext(a)?.type,"heal");
    a.healingTargetId=b.id;
    g.updateSurvivorActions(.2);
    assert.ok(b.healProgress>0);
    b.inLockerId=g.lockers[0].id;
    assert.equal(I.canHealOther(g,a,b),false);
    b.inLockerId=null;
    // AI must abandon an invalid heal, instead of guarding it indefinitely.
    c.ai.action="heal"; c.ai.targetId=b.id; c.ai.thinkTimer=10;
    b.mods=computeModifiers(["no_mither"]);
    updateSurvivorAI(g,c,.05);
    assert.equal(c.healingTargetId,null);
    // A stale generator or altruistic action cannot persist after a knockdown.
    b.mods=computeModifiers([]);
    a.status="injured"; a.hitProtectionUntil=0; a.repairTargetId=gen.id; a.healingTargetId=b.id;
    a.openingGateId=g.gates[0].id; a.sabotageTargetId=g.hooks[0].id; a.skillCheck={genId:gen.id};
    assert.equal(I.applyHit(g,g.killer,a,true),true);
    assert.equal(a.status,"downed");
    for(const field of ["repairTargetId","healingTargetId","openingGateId","sabotageTargetId","skillCheck"])assert.equal(a[field],null);
    const prior=b.healProgress;
    a.healingTargetId=b.id; a.recovering=true;
    g.updateSurvivorActions(.2);
    assert.equal(b.healProgress,prior);
    assert.ok(a.recoverProgress>0);
    // A disabled actor cannot take credit for an already-open skill check.
    a.status="healthy"; at(a,gen); gen.progress=40; gen.blockedUntil=0;
    I.startSkillCheck(g,a,gen);
    at(a,gen,100);
    I.resolveSkillCheck(g,a,true,true);
    assert.equal(gen.progress,40);
    at(c,gen); c.repairTargetId=gen.id; c.ai.pendingSkill={genId:gen.id,at:g.time,willSucceed:true};
    gen.blockedUntil=g.time+2;
    g.updateSkillChecks(0);
    assert.equal(gen.progress,40);
    assert.equal(c.ai.pendingSkill,null);
    console.log("PASS: shared healing eligibility, knockdown cancellation, recovery, stale player/AI skill checks");
  }

  {
    const g=make("killer"), k=g.killer, s=g.survivors[0], gen=g.generators[0], hook=g.hooks[0];
    gen.progress=40; gen.blockedUntil=0; gen.repairingIds=[];
    at(k,gen,150);
    assert.equal(g.startKillerAction(k,"kick_gen",{genId:gen.id}),false);
    at(k,gen);
    assert.equal(g.startKillerAction(k,"kick_gen",{genId:gen.id}),true);
    gen.repairingIds=[s.id];
    g.updateKiller(2);
    assert.equal(gen.progress,40);
    assert.equal(k.action,null);
    gen.repairingIds=[];
    assert.equal(g.startKillerAction(k,"kick_gen",{genId:gen.id}),true);
    g.updateKiller(2);
    assert.ok(gen.progress<40);
    s.status="downed"; at(s,k,10);
    assert.equal(g.startKillerAction(k,"pickup",{survivorId:s.id}),true);
    s.status="injured";
    g.updateKiller(1);
    assert.equal(k.carryingId,null);
    s.status="downed";
    assert.equal(g.startKillerAction(k,"pickup",{survivorId:s.id}),true);
    g.updateKiller(1);
    assert.equal(s.status,"carried");
    at(k,hook); hook.sabotagedUntil=g.time+10;
    assert.equal(g.startKillerAction(k,"hook",{hookId:hook.id,survivorId:s.id}),false);
    assert.notEqual(g.getKillerContext(k)?.obj,hook);
    hook.sabotagedUntil=0;
    assert.equal(g.startKillerAction(k,"hook",{hookId:hook.id,survivorId:s.id}),true);
    hook.sabotagedUntil=g.time+10;
    g.updateKiller(1);
    assert.equal(s.status,"carried");
    assert.equal(hook.survivorId,null);
    hook.sabotagedUntil=0;
    assert.equal(g.startKillerAction(k,"hook",{hookId:hook.id,survivorId:s.id}),true);
    g.updateKiller(1);
    assert.equal(s.status,"hooked");
    assert.equal(hook.survivorId,s.id);
    assert.equal(k.carryingId,null);
    console.log("PASS: timed action range, interrupted generator kick/pickup/hook, and valid completion");
  }

  {
    const g=make("killer","trapper"), k=g.killer, s=g.survivors[0], spot=floor(g);
    at(k,spot);
    k.ai.trapSpots=[{x:spot.x+45,y:spot.y,placed:false}];
    const capacity=k.trapsLeft;
    assert.equal(g.placeTrap(k),true);
    assert.equal(g.traps[0].x,spot.x,"Player traps must stay where placed");
    assert.equal(k.trapsLeft,capacity-1);
    assert.equal(g.placeTrap(k),false);
    assert.equal(k.trapsLeft,capacity-1);
    // Adjacent traps can overlap trigger radii. Exactly one may pin an actor.
    const t2=createTrap(spot.x+8,spot.y,k.id);
    g.traps.push(t2); k.trapsLeft--;
    for(const t of g.traps)t.armTimer=0;
    for(const sv of g.survivors)at(sv,spot,180);
    at(s,spot);
    s.repairTargetId=g.generators[0].id;
    g.updateTraps(.01);
    assert.equal(g.traps.filter(t=>t.triggered).length,1);
    assert.ok(s.pinnedUntil>g.time);
    assert.equal(s.repairTargetId,null);
    s.pinnedUntil=g.time; at(s,spot,180);
    g.updateTraps(.01);
    assert.equal(g.traps.length,1);
    assert.equal(k.trapsLeft,capacity-1);
    g.updateTraps(.01);
    assert.equal(k.trapsLeft,capacity-1,"An expired trap must return inventory only once");
    console.log("PASS: trap placement, overlap resistance, work interruption and inventory restoration");
  }

  {
    const g=make("killer","infector"), k=g.killer, [s,b]=g.survivors, point=floor(g);
    at(k,point); k.facing=0;
    for(const sv of g.survivors)at(sv,point,0,150);
    at(s,point,64); at(b,point,-8);
    g.input.press("ability");
    g.updateSporeStream(.2);
    assert.equal(s.infection||0,0);
    g.updateSporeStream(.3);
    assert.ok(s.infection>0);
    assert.equal(b.infection||0,0);
    assert.equal(k.stats.powerUses,1);
    g.updateSporeStream(.1);
    assert.equal(k.stats.powerUses,1);
    g.input.release("ability");
    g.updateSporeStream(.1);
    assert.equal(g.sporeStream,null);
    // The recharge add-on must influence the actual tank refill, not just the UI timer.
    k.sporeCharge=0; k.sporeRecharging=true; k.mods.sporeRechargeMult=.5;
    g.updateSporeStream(2);
    assert.equal(k.sporeCharge,50);
    g.updateSporeStream(2);
    assert.equal(k.sporeCharge,100);
    assert.equal(k.sporeRecharging,false);
    g.implantSurvivor(s,k);
    const [box,wrong]=g.removalBoxes;
    s.implantKeyBoxId=box.id;
    at(s,wrong); s.removingImplant=true; s.implantSearchProgress=.99;
    g.updateSurvivorActions(.2);
    assert.equal(s.hasImplant,true);
    assert.ok(s.implantSearched.includes(wrong.id));
    at(s,box); s.removingImplant=true; s.implantSearchProgress=.99;
    g.updateSurvivorActions(.2);
    assert.equal(s.hasImplant,false);
    assert.equal(box.corrupted,true);
    at(k,box,100);
    assert.equal(g.consumeCorruptedStation(k,box),false);
    at(k,box);
    assert.equal(g.consumeCorruptedStation(k,box),true);
    assert.equal(g.consumeCorruptedStation(k,box),false);
    assert.ok(k.corruptPurgeUntil>g.time);
    // Run the real AI entrypoint with a nearby station, not merely its shared helper.
    const aiGame=make("survivor","infector"), aiK=aiGame.killer, aiBox=aiGame.removalBoxes[0];
    at(aiK,aiBox); aiBox.corrupted=true;
    updateKillerAI(aiGame,aiK,.05);
    assert.equal(aiBox.corrupted,false);
    assert.ok(aiK.corruptPurgeUntil>aiGame.time);
    // Terminal survivors must never have their escape outcome overwritten by an implant timer.
    s.status="escaped"; s.hasImplant=true; s.implantTimer=.01;
    g.updateInfections(1);
    assert.equal(s.status,"escaped");
    console.log("PASS: spore windup, forward targeting, shared refill, station search/purge and terminal immunity");
  }

  {
    const g=make("killer"), k=g.killer, [s,t]=g.survivors, p=g.pallets[0], w=g.windows[0], locker=g.lockers[0];
    at(s,p,100);
    assert.equal(g.dropPallet(s,p),false);
    at(s,p,p.dir==="h"?0:-28,p.dir==="h"?-28:0); at(k,p);
    assert.equal(g.dropPallet(s,p),true);
    assert.equal(p.state,"down");
    assert.equal(k.status,"stunned");
    assert.equal(I.startVault(g,s,"pallet",p),false,"Pallet transition must finish before a vault");
    g.time+=1;
    assert.equal(I.startVault(g,s,"pallet",p),true);
    I.updateVault(g,s,s.vault.duration);
    assert.equal(s.vault,null);
    at(s,w,150);
    assert.equal(I.startVault(g,s,"window",w),false);
    at(s,w,w.axis==="v"?28:0,w.axis==="v"?0:28);
    assert.equal(I.startVault(g,s,"window",w),false,"Vaulting through a supporting wall is not possible");
    assert.notEqual(g.getSurvivorContext(s)?.type,"vault_window");
    at(s,w,w.axis==="v"?0:-28,w.axis==="v"?-28:0);
    assert.equal(I.startVault(g,s,"window",w),true);
    const endpoint={x:s.vault.toX,y:s.vault.toY};
    assert.equal(g.map.isSolidAt(endpoint.x,endpoint.y,g.getPathOpts()),false,"Vault lands on legal floor");
    I.updateVault(g,s,s.vault.duration);
    assert.deepEqual({x:s.x,y:s.y},endpoint);
    at(t,locker,100); assert.equal(I.enterLocker(g,t,locker),false);
    at(t,locker); assert.equal(I.enterLocker(g,t,locker),true);
    assert.equal(locker.occupantId,t.id);
    assert.equal(t.inLockerId,locker.id);
    I.exitLocker(g,t,true);
    assert.equal(locker.occupantId,null); assert.equal(t.inLockerId,null);
    // Only a real nearby gate interaction may trigger the gate-blocking perk.
    g.powerExitGates();
    const gate=g.gates[0];
    g.killer.mods=computeModifiers(["no_way_out"]);
    at(s,gate,150); s.openingGateId=gate.id;
    g.updateSurvivorActions(.1);
    assert.ok(!k.noWayOutTriggered);
    at(s,gate);
    g.updateSurvivorActions(.1);
    assert.equal(k.noWayOutTriggered,true);
    assert.ok(gate.blockedUntil>g.time);
    console.log("PASS: pallet and window lifecycle, locker consistency, gate activation and range checks");
  }

  {
    const g=make("killer"), k=g.killer,s=g.survivors[0],pos=floor(g);
    g.config.simulationAI=true;
    at(k,pos);at(s,pos,35);s.status="downed";
    k.ai.state="pickup";k.ai.targetId=s.id;k.ai.thinkTimer=0;
    assert.equal(g.canKillerAction(k,"pickup",{survivorId:s.id}),true);
    s.vx=40; s.vy=10; s.recovering=true;
    assert.ok(g.getSurvivorMovementSpeed(s,false)>0);
    updateKillerAI(g,k,.033);
    assert.equal(k.action?.type,"pickup","AI must pick up at the same legal range as a player");
    assert.equal(g.getSurvivorMovementSpeed(s,false),0);
    assert.equal(s.vx,0); assert.equal(s.vy,0); assert.equal(s.recovering,false);
    const start={x:s.x,y:s.y};
    const bystander=g.survivors[1];
    at(bystander,s,1); // Even collision separation must not displace the pickup target.
    for(let i=0;i<10;i++){
      updateSurvivorAI(g,s,1/30);
      g.moveEntity(s,40,0,1/30);
      g.resolveActorCollisions();
      g.updateKiller(1/30);
      assert.equal(s.x,start.x); assert.equal(s.y,start.y);
      assert.equal(g.isPickupLocked(s),true);
    }
    g.updateKiller(1);
    assert.equal(s.status,"carried");
    assert.equal(g.isPickupLocked(s),false);
    console.log("PASS: AI pickup holds a crawling survivor in place until carrying, including actor collisions");
  }
  {
    const g=make("survivor"),k=g.killer,s=g.playerSurvivor,pos=floor(g);
    at(k,pos);at(s,pos,35);s.status="downed";
    g.input.keys.add("d");
    assert.equal(g.startKillerAction(k,"pickup",{survivorId:s.id}),true);
    const x=s.x,y=s.y;
    g.updatePlayerSurvivor(.2);
    assert.equal(s.x,x);assert.equal(s.y,y);
    assert.equal(g.playerContext?.label,"Being picked up…");
    g.stunKiller(1);
    assert.equal(g.isPickupLocked(s),false);
    g.updatePlayerSurvivor(.2);
    assert.ok(s.x>x,"A cancelled pickup must immediately restore crawling");
    k.status="idle";k.stunTimer=0;at(s,k,35);
    assert.equal(g.startKillerAction(k,"pickup",{survivorId:s.id}),true);
    s.status="injured";
    g.updateKiller(.1);
    assert.equal(k.action,null,"Revival cancels an in-progress pickup");
    assert.equal(g.isPickupLocked(s),false);
    console.log("PASS: player movement lock and immediate release on stun or revival");
  }
  {
    // Reproduce the real problem: target begins outside pickup range, crawls
    // continuously, and the killer must close the distance and grab on the same tick.
    for(const type of ["stalker","trapper","infector"]){
      const g=make("survivor",type),k=g.killer,s=g.survivors.find(o=>!o.isPlayer);
      g.map.grid.fill(0);g.pallets=[];g.lockers=[];g.windows=[];g._opts=null;
      const point={x:12.5*TILE,y:12.5*TILE};
      at(k,point);k.facing=0;at(s,point,155);s.status="downed";
      for(const other of g.survivors)if(other!==s)at(other,point,0,450);
      k.ai.state="pickup";k.ai.targetId=s.id;k.ai.thinkTimer=0;
      let locked=null,steps=0;
      for(;steps<120&&s.status!=="carried";steps++){
        g.time+=1/30;
        g.moveEntity(s,32,0,1/30);
        updateKillerAI(g,k,1/30);
        if(k.action?.type==="pickup"&&!locked)locked={x:s.x,y:s.y};
        if(locked&&s.status==="downed"){assert.equal(s.x,locked.x);assert.equal(s.y,locked.y);}
        // Collisions and action updates run between decisions as in real matches.
        g.resolveActorCollisions();g.updateKiller(1/30);
      }
      assert.ok(locked,`${type}: never acquired the moving survivor`);
      assert.equal(s.status,"carried",`${type}: failed to finish moving-target pickup`);
      assert.ok(steps<100);
    }
    // Exercise the actual fixed-step match with held human movement while
    // the killer is initially recovering from an attack.
    const live=make("survivor","stalker"),lk=live.killer,ls=live.playerSurvivor;
    live.map.grid.fill(0);live.pallets=[];live.windows=[];live.lockers=[];live._opts=null;
    at(lk,{x:12.5*TILE,y:12.5*TILE});at(ls,lk,95);ls.status="downed";
    for(const other of live.survivors)if(other!==ls)at(other,lk,0,650);
    lk.ai.state="pickup";lk.ai.targetId=ls.id;lk.ai.thinkTimer=0;
    lk.attack.phase="recover";lk.attack.timer=.2;lk.attack.recoveryDuration=.2;lk.attack.cooldown=.2;
    live.input.keys.add("d");
    for(let i=0;i<180&&ls.status!=="carried";i++)live.update(1/60);
    assert.equal(ls.status,"carried","Fixed-step AI must acquire a player holding crawl input after recovery");
    // The expanded shared interaction radius does not permit a pickup through a wall.
    const g=make("survivor"),k=g.killer,s=g.survivors[0];
    g.map.grid.fill(0);g.pallets=[];g.lockers=[];g._opts=null;
    g.map.grid[12*g.map.width+13]=1;
    at(k,{x:13*TILE-5,y:12.5*TILE});at(s,{x:14*TILE+5,y:k.y});s.status="downed";
    assert.equal(g.tryAIPickup(k,s),false);
    g.map.grid[12*g.map.width+13]=0;g._opts=null;
    assert.equal(g.tryAIPickup(k,s),true);
    console.log("PASS: all three killers intercept a continuously crawling target; pickups remain wall-safe");
  }
  {
    const g=make("killer"),k=g.killer,s=g.survivors[0],p=g.pallets[0],w=g.windows[0];
    g.map.grid.fill(0);g.lockers=[];g.windows=[];g.pallets=[p];g._opts=null;
    const point={x:14.5*TILE,y:14.5*TILE};
    Object.assign(p,{...point,tx:14,ty:14,dir:"v",state:"up",cooldownUntil:0});
    at(s,p,-70);at(k,p,-160);s.ai.thinkTimer=0;s.ai.action="flee";
    const before=s.x;
    updateSurvivorAI(g,s,.1);
    assert.ok(s.x>before,"AI should approach the safe far side of a standing pallet");
    assert.equal(p.state,"up","Pallet must not be wasted with killer out of stun range");
    at(s,p,32);at(k,p,-30);s.ai.thinkTimer=0;
    updateSurvivorAI(g,s,.1);
    assert.equal(p.state,"down");assert.equal(k.status,"stunned");
    g.pallets=[];g.windows=[w];
    Object.assign(w,{...point,tx:14,ty:14,axis:"h"});
    g.map.grid[14*g.map.width+14]=2;g._opts=null;
    k.status="idle";k.stunTimer=0;at(k,w,-100);at(s,w,-32);s.ai.thinkTimer=0;s.ai.nextChaseVaultAt=0;
    updateSurvivorAI(g,s,.1);assert.equal(s.vault?.objId,w.id,"AI should choose a safe window vault");
    I.updateVault(g,s,s.vault.duration);
    at(k,w,100);s.ai.thinkTimer=0;
    updateSurvivorAI(g,s,.1);assert.equal(s.vault,null,"AI must not immediately reverse-vault");
    console.log("PASS: survivor pallet commitment, meaningful drop, safe window vault and reverse-vault cooldown");
  }
  {
    const g=make("survivor"),k=g.killer,s=g.survivors[0],w=g.windows[0],p=g.pallets[0];
    g.map.grid.fill(0);g.lockers=[];g.windows=[w];g.pallets=[];g._opts=null;
    const point={x:14.5*TILE,y:14.5*TILE};
    Object.assign(w,{...point,tx:14,ty:14,axis:"h"});
    for(let y=0;y<g.map.height;y++)g.map.grid[y*g.map.width+14]=1;
    g.map.grid[14*g.map.width+14]=2;
    at(k,w,-32);at(s,w,64);s.status="downed";k.ai.state="pickup";k.ai.targetId=s.id;k.ai.thinkTimer=0;
    updateKillerAI(g,k,.033);
    assert.equal(k.vault?.objId,w.id,"Killer must vault toward a downed target behind a window");
    I.updateVault(g,k,k.vault.duration);
    g.map.grid.fill(0);g.windows=[];g.pallets=[p];g._opts=null;
    Object.assign(p,{x:point.x+32,y:point.y+32,tx:15,ty:15,dir:"v",state:"down",cooldownUntil:0});
    at(k,point);at(s,point,100);k.ai.state="pickup";k.ai.targetId=s.id;k.ai.thinkTimer=0;
    const before=k.x;
    updateKillerAI(g,k,.033);
    assert.notEqual(k.action?.type,"break_pallet","Do not break a pallet that does not block pursuit");
    assert.ok(k.x>before);
    console.log("PASS: killer pursuit through a useful window and no unnecessary pallet break");
  }

  {
    const g=make("killer"), [s,t]=g.survivors, gate=g.gates[0];
    g.powerExitGates();
    assert.equal(g.gatesPoweredAt,g.time);
    const approach={x:gate.side==="left"?52:g.worldW-52,y:gate.y};
    at(s,approach);at(t,approach,100);at(g.killer,g.gates[1]);
    s.ai.thinkTimer=0;s.ai.knownGateIds=[];s.ai.endgameRole="survivalist";
    gate.progress=.94;
    updateSurvivorAI(g,s,.033);
    assert.equal(s.ai.knownGateIds.length,2,"Powered gate locations are shared");
    assert.equal(s.ai.action,"escape");assert.equal(s.ai.targetId,gate.id);
    assert.equal(s.openingGateId,gate.id);
    assert.ok(!s.removingImplant&&!s.healingTargetId);
    g.updateSurvivorActions(2);
    assert.equal(gate.open,true,"Nearly completed gate must finish normally");
    s.ai.thinkTimer=0; updateSurvivorAI(g,s,.033);
    assert.equal(s.ai.targetId,gate.id);
    console.log("PASS: powered gate discovery, nearby gate commitment, normal opening, escape priority");
  }
  {
    const {AudioEngine}=await vite.ssrLoadModule("/src/game/audio.js");
    const audio=new AudioEngine(),events=[];
    audio.ctx={};audio.setListenerPosition(100,100);
    audio.noiseAt=(...args)=>events.push(["noise",...args]);
    audio.toneAt=(...args)=>events.push(["tone",...args]);
    audio.vault(150,100);assert.equal(events.length,1);
    audio.vault(1300,100);assert.equal(events.length,1,"Distant vaults must not sound local");
    audio.palletDrop(150,100);audio.generatorKickAt(150,100);audio.lockerAt(150,100);
    assert.equal(events.length,7);
    const s={id:"step",kind:"survivor",status:"healthy",x:100,y:100},listener=s;
    let steps=0;audio.footstepAt=()=>steps++;
    audio.updateFootsteps([s],listener,.1,1);
    for(let i=0;i<10;i++){s.x+=10;audio.updateFootsteps([s],listener,.1,1+i*.1);}
    assert.ok(steps>=2&&steps<=3,"Footstep cadence is based on actual movement");
    const prev=steps;s.x+=300;audio.updateFootsteps([s],listener,.1,3);
    assert.equal(steps,prev,"Teleports do not generate footstep bursts");
    s.inLockerId="hidden";s.x+=45;audio.updateFootsteps([s],listener,.1,4);
    assert.equal(steps,prev,"Hidden characters do not generate footsteps");
    audio.enabled=false;s.inLockerId=null;s.x+=45;audio.updateFootsteps([s],listener,.1,5);
    assert.equal(steps,prev,"Muted audio must not emit steps");
    console.log("PASS: spatial action cues, movement-based footsteps, hidden/teleport/mute handling");
  }

  {
    // Only a connected floor component is eligible for the final-survivor hatch.
    const g=make("killer"),s=g.survivors[0],k=g.killer;
    g.map.grid.fill(1);g.pallets=[];g.lockers=[];g._opts=null;
    for(let y=8;y<18;y++)for(let x=8;x<18;x++)g.map.grid[y*g.map.width+x]=0;
    for(let y=25;y<40;y++)for(let x=25;x<40;x++)g.map.grid[y*g.map.width+x]=0;
    at(s,{x:12.5*TILE,y:12.5*TILE});
    for(const other of g.survivors)if(other!==s)other.status="escaped";
    g.checkEnd();
    assert.ok(g.hatch?.open);
    assert.ok(g.hatch.x>=8*TILE&&g.hatch.x<18*TILE&&g.hatch.y>=8*TILE&&g.hatch.y<18*TILE);
    assert.equal(g.map.tileAtWorld(g.hatch.x,g.hatch.y),0);
    const hatch=g.hatch;g.checkEnd();assert.equal(g.hatch,hatch,"Hatch spawns exactly once");
    // Interaction through a wall is invalid for both roles.
    g.map.grid.fill(0);g.map.grid[12*g.map.width+13]=1;g._opts=null;
    at(s,{x:13*TILE-8,y:12.5*TILE});at(k,s);
    g.hatch={id:"hatch",x:14*TILE+4,y:s.y,open:true};
    assert.equal(g.canUseHatch(s),false);
    assert.equal(g.canKillerAction(k,"close_hatch"),false);
    s.hatchInteracting=true;g.updateSurvivorActions(.5);
    assert.equal(s.hatchProgress||0,0);
    at(s,g.hatch);assert.equal(g.canUseHatch(s),true);
    s.hatchInteracting=true;g.updateSurvivorActions(3);
    assert.equal(s.status,"escaped");
    console.log("PASS: connected hatch placement, shared wall-safe interaction, and real hatch escape");
  }
  {
    const g=make("killer"),s=g.survivors[0],k=g.killer,[gate,otherGate]=g.gates;
    g.powerExitGates();g.endgameCollapse.remaining=5;
    at(s,gate);gate.progress=.99;s.openingGateId=gate.id;
    g.updateSurvivorActions(1);
    assert.equal(gate.open,true);assert.equal(g.endgameCollapse.remaining,45);
    g.endgameCollapse.remaining=12;
    at(s,otherGate);otherGate.progress=.99;s.openingGateId=otherGate.id;
    g.updateSurvivorActions(1);
    assert.equal(otherGate.open,true);assert.equal(g.endgameCollapse.remaining,12,"Second gate cannot reset endgame");
    // Last survivor may still have an undiscovered hatch, but should use a known open gate.
    for(const other of g.survivors)if(other!==s)other.status="escaped";
    g.hatch={id:"hatch",x:g.worldW/2,y:g.worldH/2,open:true};g.hatchSpawned=true;
    s.ai.knownHatch=null;s.ai.thinkTimer=0;
    const nearGate={x:otherGate.side==="left"?85:g.worldW-85,y:otherGate.y};
    at(s,nearGate);at(k,gate);updateSurvivorAI(g,s,.1);
    assert.equal(s.ai.action,"escape");assert.equal(s.ai.targetId,otherGate.id);
    s.status="downed";s.ai.knownHatch=null;s.ai.thinkTimer=0;at(s,nearGate);
    const distanceBefore=Math.hypot(s.x-otherGate.x,s.y-otherGate.y);
    updateSurvivorAI(g,s,.1);
    assert.ok(Math.hypot(s.x-otherGate.x,s.y-otherGate.y)<distanceBefore,"Downed bots crawl toward an open exit");
    console.log("PASS: bounded first-gate grace period and healthy/downed AI exit priorities");
  }
  {
    const g=make("killer"),s=g.survivors[0];
    g.powerExitGates();for(const other of g.survivors)if(other!==s)other.status="sacrificed";
    s.status="hooked";s.hookStage=2;s.hookTimer=10;s.selfUnhookAttempts=0;
    g.checkEnd();assert.equal(s.status,"hooked");assert.equal(g.ended,false);
    const random=Math.random;try{Math.random=()=>.5;assert.equal(g.attemptSelfUnhook(s),true);}finally{Math.random=random;}
    assert.equal(s.selfUnhookAttempts,1);assert.equal(s.hookTimer,8.5);
    g.updateHooks(10);g.checkEnd();assert.equal(g.ended,true);
    console.log("PASS: endgame preserves self-unhook opportunity and still finishes at timer expiry");
  }

  {
    let ends=0;
    const g=make("survivor","stalker",()=>ends++), s=g.playerSurvivor, gate=g.gates[0];
    g.powerExitGates();
    gate.open=true;
    at(s,gate); s.pinnedUntil=g.time+2;
    g.updateEscapes(); assert.notEqual(s.status,"escaped");
    s.pinnedUntil=0;
    g.updateEscapes();
    assert.equal(s.status,"escaped");
    g.checkEnd(); g.checkEnd();
    assert.equal(ends,1);
    const time=g.time; g.update(1); assert.equal(g.time,time);
    const replay=make(); replay.setPaused(true);
    const replayTime=replay.time; replay.update(1); assert.equal(replay.time,replayTime);
    replay.setPaused(false); replay.update(.001); assert.ok(replay.time>replayTime);
    assert.equal(replay.ended,false);
    assert.equal(replay.gensDone,0);
    const input=replay.input;
    const key=k=>({key:k,target:{tagName:"BODY"},repeat:false,preventDefault(){}});
    input.handleKeyDown(key("j")); input.press("primary"); input.handleKeyUp(key("j"));
    assert.equal(input.isHeld("primary"),true); input.release("primary");
    assert.equal(input.isHeld("primary"),false);
    input.handleKeyDown(key("q")); input.handleKeyDown(key("f")); input.handleKeyUp(key("q"));
    assert.equal(input.isHeld("ability"),true); input.handleKeyUp(key("f"));
    assert.equal(input.isHeld("ability"),false);
    console.log("PASS: escape validity, one-shot end callback, paused/finished clocks, fresh match and mixed input");
  }
} finally {
  for(const game of games)game.destroy();
  await vite.close();
}
console.log("Nightfall gameplay integration regression suite passed.");
