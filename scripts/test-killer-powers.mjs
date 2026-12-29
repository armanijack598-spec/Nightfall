import assert from "node:assert/strict";
import { createServer } from "vite";

globalThis.navigator ||= { userAgent: "Nightfall power regression tests" };
const vite = await createServer({ configFile:"./vite.config.js", optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true},appType:"custom" });
const games = [];
const near = (a,b,eps=1e-7) => assert.ok(Math.abs(a-b)<eps, `${a} != ${b}`);
try {
  const { Game } = await vite.ssrLoadModule("/src/game/Game.js");
  const { Input } = await vite.ssrLoadModule("/src/game/input.js");
  const { KILLER_ADDONS,computeModifiers } = await vite.ssrLoadModule("/src/game/perks.js");
  const { TILE } = await vite.ssrLoadModule("/src/game/config.js");
  const base = computeModifiers([]);
  const additive = new Set(["trapPinBonus","auraRangeBonus","implantAuraRangeBonus"]);
  let combinations=0;
  for (const type of ["stalker","trapper","infector"]) {
    const addons=KILLER_ADDONS.filter(a=>a.killer===type);
    assert.equal(addons.length,25);
    for (let i=0;i<addons.length;i++) {
      const a=addons[i];
      assert.ok(a.implemented && a.description);
      for (let j=i;j<addons.length;j++) {
        const chosen=i===j?[a]:[a,addons[j]];
        const mods=computeModifiers([],chosen.map(x=>x.id));
        for(const key of new Set(chosen.flatMap(x=>Object.keys(x.effects)))) {
          const initial=base[key]??(additive.has(key)?0:1);
          const expected=chosen.reduce((v,x)=>additive.has(key)?v+(x.effects[key]??0):v*(x.effects[key]??1),initial);
          assert.ok(Number.isFinite(mods[key]),`${a.id}: ${key} is not wired`);
          near(mods[key],expected);
          if(key==="clueRangeMult") near(mods.clueRange,expected);
        }
        combinations++;
      }
    }
  }
  console.log(`PASS: 75 add-ons; ${combinations} single/pair modifier combinations`);
  function make(type,addons=[],mode="killer") {
    const g=new Game({canvas:null,config:{mode,killerType:type,perks:[],addons:[],killerAddons:[]},input:new Input(),
      audio:new Proxy({}, {get:(_,key)=>key==="ctx"||key==="ambientNodes"?null:()=>{}}),settings:{sound:false,debug:false},onSnapshot:()=>{},onEnd:()=>{}});
    games.push(g);
    g.time=50;
    // Isolated deterministic power arena, using the real map collision implementation.
    g.map.grid.fill(0);g.pallets=[];g.lockers=[];g._opts=null;
    const x=10.5*TILE,y=10.5*TILE;
    Object.assign(g.killer,{x,y,facing:0,speed:g.killerDef.speed,mods:computeModifiers([],addons)});
    for(const s of g.survivors) Object.assign(s,{x,y:y+250,status:"healthy",mods:base,hitProtectionUntil:0,infection:0});
    return g;
  }
  {
    const g=make("stalker"),k=g.killer,s=g.survivors[0],start=k.x;
    s.x=start+90;s.y=k.y;
    assert.equal(g.startLunge(k,{mobilityOnly:true}),true);
    g.updateKiller(.3);g.updateKiller(.6);
    near(k.x-start,g.killerDef.speed*g.killerDef.ability.speedMult*g.killerDef.ability.duration);
    assert.equal(s.status,"healthy");assert.equal(g.rushCharges(k),1);
    k.attack.phase="ready";k.facing=Math.PI;
    assert.equal(g.startLunge(k,{mobilityOnly:true}),true);
    assert.equal(g.rushCharges(k),0);
    g.updateRushRecharge(k,20);assert.equal(g.rushCharges(k),2);
    const attack=make("stalker"),a=attack.killer,t=attack.survivors[0];t.x=a.x+70;t.y=a.y;
    attack.startLunge(a);attack.updateKiller(.3);attack.updateKiller(.1);
    assert.equal(t.status,"injured");
    console.log("PASS: Stalker finite rush travel, non-attacking mobility, independent recharge and attacking rush");
  }
  {
    const g=make("trapper",["trapper_21","trapper_24"],"survivor"),k=g.killer,s=g.survivors[0];
    const x=k.x,y=k.y;
    k.ai.trapSpots=[{x:x+45,y,placed:false}];
    assert.equal(g.placeTrap(k),true);
    const t=g.traps[0];near(t.x,x);near(t.y,y);near(t.radius/18,1.6);
    k.x=x+100;assert.equal(g.startKillerAction(k,"place_trap",{}),false);k.x=x;
    s.x=x;s.y=y;g.updateTraps(.1);assert.equal(s.status,"healthy");
    t.armTimer=0;g.updateTraps(.1);assert.equal(s.status,"injured");
    g.time=s.pinnedUntil+.01;g.updateTraps(.1);assert.equal(k.trapsLeft,g.killerDef.ability.maxTraps);
    const h=make("trapper",["trapper_17","trapper_23"]),hk=h.killer,hs=h.survivors[0];
    h.placeTrap(hk);h.traps[0].armTimer=0;hs.x=hk.x;hs.y=hk.y;h.updateTraps(.1);
    near(hs.pinnedUntil-h.time,4);
    console.log("PASS: Trapper shared placement, arming, cooldown, radius/pin caps and inventory recovery");
  }
  {
    const a=make("infector"),b=make("infector");
    for(const g of [a,b]) {g.survivors[0].x=g.killer.x+90;g.survivors[0].y=g.killer.y;g.input.press("ability");}
    a.updateSporeStream(.65);for(let i=0;i<13;i++)b.updateSporeStream(.05);
    near(a.survivors[0].infection,b.survivors[0].infection);near(a.killer.sporeCharge,b.killer.sporeCharge);
    near(a.survivors[0].infection,38*.2);near(a.killer.sporeCharge,96);
    const g=make("infector"),k=g.killer,s=g.survivors[0];
    s.x=k.x+100;s.y=k.y;
    g.map.grid[Math.floor(k.y/TILE)*g.map.width+Math.floor(k.x/TILE)+1]=2;
    g.input.press("ability");g.updateSporeStream(1);assert.equal(s.infection,0,"Solid window must block spray");
    const h=make("infector"),hk=h.killer,hs=h.survivors[0];hs.x=hk.x+250;hs.y=hk.y;
    h.input.press("ability");h.updateSporeStream(1);assert.equal(hs.infection,0,"No infection past the stream endpoint");
    console.log("PASS: Infector frame-invariant windup, infection/drain, obstacle and endpoint counterplay");
  }
} finally {
  for(const g of games)g.destroy?.();
  await vite.close();
}
