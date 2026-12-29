// Nightfall-original perks. No reference-perk effects are defined here.
// Event handlers run for both human and AI actors, use trial time, and store
// state on each actor (never on the shared catalogue or modifier object).
const dist = (a, b) => a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity;
const standing = s => !!s && ["healthy", "injured"].includes(s.status) && !s.inLockerId;
const idleGen = g => !!g && !g.repaired && !g.blockedPermanently && !(g.repairingIds || []).length;
const openGen = g => !!g && !g.repaired && !g.blockedPermanently;
const closest = (list, from, predicate, range = Infinity) => {
  let best = null;
  for (const item of list || []) if (predicate(item) && dist(from, item) < range) { best = item; range = dist(from, item); }
  return best;
};
function shiftGen(g, amount, respectCap = true) {
  if (!openGen(g) || (respectCap && amount < 0 && (g.regressionEvents || 0) >= 8)) return false;
  const before = g.progress || 0;
  g.progress = Math.max(0, Math.min(100, before + amount));
  return before !== g.progress;
}
const healCredit = (s, amount) => { if (s?.status === "injured") s.healProgress = Math.min(0.95, (s.healProgress || 0) + amount); };
const distanceFromKiller = (g, a) => dist(g.killer, a);
const moving = s => Math.hypot(s.vx || 0, s.vy || 0);
const mod = (g, a) => a?.kind === "survivor" && a.isPlayer ? g.playerMods : a?.mods;
const stateOf = (a, id) => a?.originalPerkStates?.[id];
const stateFor = (a, id) => (a.originalPerkStates ||= {})[id] ||= {};
const inWindow = (g, s) => !!s && (s.activeUntil || 0) > g.time;
function mark(g, source, target, id, duration) {
  if (!target) return false;
  (target.originalPerkMarks ||= {})[id] = { ownerId: source.id, until: g.time + duration };
  return true;
}
export function originalEquipped(g, a, id) {
  const rule = ORIGINAL_PERKS[id];
  return !!rule && a?.kind === rule.role && !!mod(g,a)?.originalPerks?.includes(id) &&
    (!rule.hex || !!g.isHexActive?.(id));
}
export function originalMarked(g, target, id) {
  const m = target?.originalPerkMarks?.[id];
  return !!m && m.until > g.time && m.ownerId === g.killer?.id && originalEquipped(g, g.killer, id);
}
export function originalActive(g, a, id) {
  return originalEquipped(g,a,id) && inWindow(g,stateOf(a,id));
}
function grantHaste(g, s, mult, seconds) {
  if (!standing(s)) return;
  // Never extend a stronger hit/sprint burst by applying a weaker bonus.
  (s.originalHasteWindows ||= []).push({ mult, until: g.time + seconds });
  g.applyStatusEffect?.(s,"haste",seconds);
}
export function originalSurvivorHaste(g, s) {
  const windows = s.originalHasteWindows;
  if (!windows?.length) return 1;
  s.originalHasteWindows = windows.filter(w => w.until > g.time);
  return s.originalHasteWindows.reduce((max,w) => Math.max(max,w.mult),1);
}
function reveal(g, k, s, id, duration) {
  return standing(s) && mark(g,k,s,id,duration);
}

// A trigger returns a function which records the cooldown only if its effect
// actually happened. Conditions, charges, and limits stay local to each rule.
const survivor = (description, options = {}) => ({ role:"survivor", description, ...options });
const killer = (description, options = {}) => ({ role:"killer", description, ...options });
const hex = (description, options = {}) => killer(description + " Disabled immediately when its Hex Totem is cleansed.", { ...options, hex:true });
export const ORIGINAL_PERKS = Object.freeze({
  field_mechanic: survivor("After switching to a different unfinished Generator, your first successful Skill Check there adds 3 extra percentage points. 25-second cooldown.", {
    cooldown:25, events:{
      repair_start:({s,c})=>{if(s.lastGen!==c.gen.id){s.pendingGen=s.lastGen?c.gen.id:null;s.lastGen=c.gen.id;}},
      skill:({s,c,fire})=>{
        if(c.gen&&c.success&&s.pendingGen===c.gen.id){fire(()=>shiftGen(c.gen,3));s.pendingGen=null;}
      }
    }
  }),
  combat_medic: survivor("After reviving another Survivor, gain 30% faster healing of other Survivors for 15 seconds. 30-second cooldown.", {
    cooldown:30, duration:15, events:{ revive:({fire})=>fire() }, factors:{ heal:({active})=>active?1.30:1 }
  }),
  lightfoot: survivor("After completing a Window vault, leave no Scratch Marks for 4 seconds. 22-second cooldown.", {
    cooldown:22,duration:4,events:{vault:({c,fire})=>c.type==="window"&&fire()},flags:{scratchHidden:({active})=>active}
  }),
  safe_hands: survivor("Rescuing a Survivor while the Killer is at least 240 units away grants the rescued Survivor 20% healing progress if injured. 30-second cooldown.", {
    cooldown:30,events:{rescue:({g,c,fire})=>distanceFromKiller(g,c.target)>=240&&c.target.status==="injured"&&fire(()=>healCredit(c.target,.20))}
  }),
  quick_thinker: survivor("After failing a Generator Skill Check, your Skill Check success zones are 35% wider for 18 seconds. 30-second cooldown.", {
    cooldown:30,duration:18,events:{skill:({c,fire})=>c.gen&&!c.success&&fire()},factors:{skillZone:({active})=>active?1.35:1}
  }),
  ghost_walker: survivor("Scratch Marks left while moving at 110 units per second or slower disappear after 1.25 seconds instead of 5.", {
    factors:{scratchLife:({a})=>moving(a)<=110 ? .25 : 1}
  }),
  shadow_meld: survivor("After spending at least 3 seconds in a Locker, exit it to hide Scratch Marks and injury tracking noises for 6 seconds. 25-second cooldown.", {
    cooldown:25,duration:6,events:{locker_exit:({c,fire})=>c.hiddenFor>=3&&fire()},flags:{scratchHidden:({active})=>active,gruntHidden:({active})=>active}
  }),
  urban_evader: survivor("Walk 25% faster while the Killer is within 220 units. Does not increase running speed.", {
    factors:{survivorMove:({g,a,c})=>!c.running&&standing(a)&&distanceFromKiller(g,a)<=220?1.25:1}
  }),
  marathoner: survivor("Run at least 120 units per second for 6 uninterrupted seconds while more than 260 units from the Killer to gain 6% running speed for 8 seconds. 30-second cooldown.", {
    cooldown:30,duration:8,events:{tick:({g,a,s,c,fire})=>{
      s.runTime=standing(a)&&!a.vault&&moving(a)>=120&&distanceFromKiller(g,a)>260?(s.runTime||0)+c.dt:0;
      if(s.runTime>=6) fire(()=>{s.runTime=0;});
    }},factors:{survivorMove:({g,a,c,active})=>active&&c.running&&distanceFromKiller(g,a)>260?1.06:1}
  }),
  steady_hands: survivor("While repairing a Generator alone, Skill Check success zones are 25% wider.", {
    factors:{skillZone:({c})=>c.gen&&c.gen.repairingIds?.length===1?1.25:1}
  }),
  perfect_focus: survivor("On Generators with at least 50% progress, the Great zone occupies 60% more of the success zone, but the overall success zone is 15% narrower.", {
    great:true,factors:{skillZone:({c})=>c.gen?.progress>=50 ? .85 : 1,bonusZone:({c})=>c.gen?.progress>=50?1.60:1}
  }),
  all_or_nothing: survivor("Great Generator Skill Checks grant 4 extra percentage points (18-second cooldown). Every failed Generator Skill Check costs 3 additional percentage points.", {
    great:true,cooldown:18,events:{skill:({c,fire})=>{
      if(!c.gen)return;
      if(!c.success)shiftGen(c.gen,-3,false);
      else if(c.bonus)fire(()=>shiftGen(c.gen,4));
    }}
  }),
  iron_skin: survivor("While injured, successfully stunning the Killer with a Pallet clears Hindered and increases vault speed by 15% for 6 seconds. 35-second cooldown. Does not absorb hits.", {
    cooldown:35,duration:6,events:{pallet_stun:({a,fire})=>a.status==="injured"&&fire(()=>{delete a.statusEffects?.hindered;})},factors:{vault:({active})=>active?1.15:1}
  }),
  self_medicate: survivor("You can heal yourself without a charged Med-Kit, at 70% of normal self-healing speed. A charged Med-Kit removes this penalty.", {
    flags:{selfHeal:()=>true},factors:{selfHeal:({a})=>a.itemId==="medkit"&&a.itemCharges>0?1:.70}
  }),
  field_medic: survivor("While healthy, heal injured teammates 35% faster during the first half of their healing progress. Does not affect your own healing.", {
    factors:{heal:({a,c})=>a.status==="healthy"&&c.target?.healProgress<.5?1.35:1}
  }),
  sixth_sense: survivor("When the Killer is within 280 units, reveal their Aura for 3 seconds. 35-second cooldown.", {
    cooldown:35,duration:3,events:{tick:({g,a,fire})=>standing(a)&&distanceFromKiller(g,a)<=280&&fire()},flags:{killerAura:({active})=>active}
  }),
  glass_cannon: survivor("While healthy, repair Generators, heal other Survivors, and open Exit Gates 18% faster. A hit while healthy puts you directly into the Dying State.", {
    flags:{oneHitDown:()=>true},factors:{repair:({a})=>a.status==="healthy"?1.18:1,heal:({a})=>a.status==="healthy"?1.18:1,gate:({a})=>a.status==="healthy"?1.18:1}
  }),
  quiet_step: survivor("While injured and standing still or walking at 110 units per second or slower, suppress injury tracking noises. Scratch Marks are unaffected.", {
    flags:{gruntHidden:({a})=>a.status==="injured"&&moving(a)<=110}
  }),
  nimble_fingers: survivor("While using a Toolbox to repair, your Toolbox charge consumption is reduced by 35%. No extra repair speed.", {
    factors:{toolboxCost:()=>.65}
  }),
  hyperaware: survivor("When a damaging hit leaves you standing, reveal the Killer's Aura for 6 seconds. 40-second cooldown.", {
    cooldown:40,duration:6,events:{hit:({a,fire})=>standing(a)&&fire()},flags:{killerAura:({active})=>active}
  }),
  built_different: survivor("While injured, vault dropped Pallets 25% faster. The bonus has a 20-second cooldown after use; Windows are unaffected.", {
    cooldown:20,events:{vault_start:({a,c,fire})=>a.status==="injured"&&c.type==="pallet"&&fire(()=>{c.perkSpeed=Math.min(1.35,(c.perkSpeed||1)*1.25);})}
  }),
  high_stakes: survivor("Repair Generators at 80% progress or higher 20% faster. Failed Skill Checks at those Generators cost 4 extra percentage points.", {
    factors:{repair:({c})=>c.gen?.progress>=80?1.20:1},events:{skill:({c})=>c.gen&&!c.success&&c.before>=80&&shiftGen(c.gen,-4,false)}
  }),
  safety_net: survivor("After you unhook a teammate, their existing hit-protection window is extended by 2 seconds. 35-second cooldown.", {
    cooldown:35,events:{rescue:({g,c,fire})=>fire(()=>{c.target.hitProtectionUntil=Math.max(g.time,c.target.hitProtectionUntil||0)+2;c.target.unhookProtectionUntil=Math.max(g.time,c.target.unhookProtectionUntil||0)+2;})}
  }),
  safe_harbor: survivor("Recover from the Dying State 50% faster while the Killer is farther than 260 units. Crawl 10% slower. Does not grant self-revival.", {
    factors:{recover:({g,a})=>distanceFromKiller(g,a)>260?1.50:1,crawl:()=>.90}
  }),
  last_breath: survivor("When you enter the Dying State, crawl 45% faster for 8 seconds. 40-second cooldown.", {
    cooldown:40,duration:8,events:{tick:({a,s,fire})=>{if(a.status==="downed"&&s.previous!=="downed")fire();s.previous=a.status;}},factors:{crawl:({active})=>active?1.45:1}
  }),
  rally_cry: survivor("When you contribute to completing a Generator, other standing Survivors within 220 units gain 10% Haste for 5 seconds. 25-second cooldown.", {
    cooldown:25,events:{gen_complete:({g,a,c,fire})=>{
      const allies=g.survivors.filter(x=>x!==a&&standing(x)&&dist(x,c.gen)<=220);
      if(allies.length)fire(()=>allies.forEach(x=>grantHaste(g,x,1.10,5)));
    }}
  }),
  circuit_medic: survivor("After healing another Survivor, your next successful Generator Skill Check within 45 seconds adds 4 extra percentage points. 25-second cooldown after triggering.", {
    cooldown:25,duration:45,events:{heal:({g,s})=>{if(g.time>=(s.readyAt||0))s.activeUntil=g.time+45;},skill:({g,s,c,fire})=>c.gen&&c.success&&inWindow(g,s)&&fire(()=>shiftGen(c.gen,4),0)}
  }),
  quick_repair: survivor("Begin repairing your first or a different Generator to repair it 25% faster for 5 seconds. 22-second cooldown. Returning to the same Generator does not retrigger it.", {
    cooldown:22,duration:5,events:{repair_start:({s,c,fire})=>{if(s.lastGen!==c.gen.id){fire(()=>{s.gen=c.gen.id;});s.lastGen=c.gen.id;}}},
    factors:{repair:({s,c,active})=>active&&s.gen===c.gen?.id?1.25:1}
  }),
  last_resort: survivor("Once per Trial, when your second Hook Stage has 8 seconds or less remaining, add 12 seconds to its timer. No guaranteed self-unhook or self-revival.", {
    limit:1,events:{hook_tick:({a,fire})=>a.hookStage===2&&a.hookTimer>0&&a.hookTimer<=8&&fire(()=>{a.hookTimer+=12;})}
  }),

  predator_instinct: killer("Upon putting a Survivor into the Dying State, reveal the closest other standing Survivor within 380 units for 4 seconds. 25-second cooldown.", {
    cooldown:25,events:{hit:({g,a,c,fire})=>{if(c.target.status!=="downed")return;const t=closest(g.survivors,c.target,x=>x!==c.target&&standing(x),380);if(t)fire(()=>reveal(g,a,t,"predator_instinct",4));}}
  }),
  savage_pursuit: killer("When a Survivor completes a vault within 150 units of you, gain 5% movement speed for 4 seconds. 25-second cooldown.", {
    cooldown:25,duration:4,events:{survivor_vault:({a,c,fire})=>dist(a,c.target)<=150&&fire()},factors:{killerMove:({active})=>active?1.05:1}
  }),
  hex_overgrowth: hex("Damaging a Generator causes the nearest other unattended Generator within 320 units to regress at an additional 0.25 percentage points per second for 12 seconds. 28-second cooldown.", {
    cooldown:28,events:{kick:({g,a,c,fire})=>{const t=closest(g.generators,c.gen,x=>x!==c.gen&&idleGen(x)&&x.progress>0,320);if(t)fire(()=>mark(g,a,t,"hex_overgrowth",12));}}
  }),
  heavy_hand: killer("After being stunned by a Pallet, break your next Pallet 30% faster within 15 seconds. 25-second cooldown after the stun.", {
    cooldown:25,duration:15,events:{stunned:({fire})=>fire(),pallet_break:({s})=>{s.activeUntil=0;}},factors:{breakPallet:({active})=>active?1.30:1}
  }),
  closing_distance: killer("When a successful hit damages a different Survivor than your previous successful hit, gain 6% movement speed for 7 seconds. 25-second cooldown.", {
    cooldown:25,duration:7,events:{hit:({s,c,fire})=>{if(s.previousId&&s.previousId!==c.target.id)fire();s.previousId=c.target.id;}},factors:{killerMove:({active})=>active?1.06:1}
  }),
  hex_last_light: hex("When Exit Gates become powered, reveal any standing Survivors within 260 units of an Exit Gate for 7 seconds, once per Trial.", {
    limit:1,events:{power:({g,a,fire})=>fire(()=>{for(const t of g.survivors)if(standing(t)&&g.gates.some(x=>dist(x,t)<=260))reveal(g,a,t,"hex_last_light",7);})}
  }),
  keen_senses: killer("After damaging a Generator, reveal the closest moving standing Survivor within 300 units of that Generator for 4 seconds. 25-second cooldown.", {
    cooldown:25,events:{kick:({g,a,c,fire})=>{const t=closest(g.survivors,c.gen,x=>standing(x)&&moving(x)>8,300);if(t)fire(()=>reveal(g,a,t,"keen_senses",4));}}
  }),
  lockdown: killer("Damage a Generator that had at least 60% progress to block it for 5 seconds. 35-second cooldown.", {
    cooldown:35,events:{kick:({g,c,fire})=>c.before>=60&&fire(()=>{c.gen.blockedUntil=Math.max(c.gen.blockedUntil||0,g.time+5);})}
  }),
  chain_hunt: killer("After hooking a Survivor, reveal the nearest other standing Survivor actively repairing a Generator within 500 units for 5 seconds. 30-second cooldown.", {
    cooldown:30,events:{hook:({g,a,c,fire})=>{const t=closest(g.survivors,c.target,x=>x!==c.target&&standing(x)&&x.repairTargetId,500);if(t)fire(()=>reveal(g,a,t,"chain_hunt",5));}}
  }),
  scorched_circuit: killer("Damaged Generators regress an extra 0.30 percentage points per second for 10 seconds while unattended and regressing. 25-second cooldown.", {
    cooldown:25,events:{kick:({g,a,c,fire})=>fire(()=>mark(g,a,c.gen,"scorched_circuit",10))}
  }),
  pressure_valve: killer("A Generator completion primes your next Generator damage within 25 seconds to remove 3 additional percentage points. 25-second cooldown after the bonus is spent.", {
    cooldown:25,duration:25,events:{gen_complete:({g,s})=>{if(g.time>=(s.readyAt||0))s.activeUntil=g.time+25;},kick:({g,s,c,fire})=>inWindow(g,s)&&fire(()=>shiftGen(c.gen,-3),0)}
  }),
  clinical_instinct: killer("For 12 seconds after hooking a Survivor, reveal standing Survivors healing or being healed within 280 units of you. 35-second cooldown.", {
    cooldown:35,duration:12,events:{hook:({fire})=>fire()},flags:{healingAura:({active,g,a,c})=>active&&dist(a,c.target)<=280&&!!(c.target.selfHealing||c.target.healingTargetId||g.survivors.some(s=>s.healingTargetId===c.target.id))}
  }),
  cruel_calibration: killer("After damaging a Generator, its Skill Check success zones are 20% smaller for 12 seconds. 25-second cooldown.", {
    cooldown:25,events:{kick:({g,a,c,fire})=>fire(()=>mark(g,a,c.gen,"cruel_calibration",12))},
    factors:{killerSkillZone:({g,c})=>originalMarked(g,c.gen,"cruel_calibration") ? .80 : 1}
  }),
  rattled_nerves: killer("A Survivor who completes a vault within 160 units of you faces 20% faster Skill Check needles for 14 seconds. 25-second cooldown.", {
    cooldown:25,events:{survivor_vault:({g,a,c,fire})=>dist(a,c.target)<=160&&fire(()=>mark(g,a,c.target,"rattled_nerves",14))},
    factors:{killerSkillSweep:({g,c})=>originalMarked(g,c.survivor,"rattled_nerves")?1.20:1}
  }),
  splintered_maul: killer("After breaking a Pallet, your next Pallet stun within 20 seconds is 20% shorter. 25-second cooldown after breaking the Pallet.", {
    cooldown:25,duration:20,events:{pallet_break:({fire})=>fire(),stunned:({s})=>{s.activeUntil=0;}},factors:{stunDuration:({active})=>active ? .80 : 1}
  }),
  demolition_order: killer("After breaking a Pallet, damage your next Generator 30% faster within 20 seconds. 25-second cooldown.", {
    cooldown:25,duration:20,events:{pallet_break:({fire})=>fire(),kick:({s})=>{s.activeUntil=0;}},factors:{kickSpeed:({active})=>active?1.30:1}
  }),
  aftershock: killer("After a successful damaging hit, the closest actively repaired Generator within 150 units of the struck Survivor loses 2 percentage points. 28-second cooldown.", {
    cooldown:28,events:{hit:({g,c,fire})=>{const t=closest(g.generators,c.target,x=>openGen(x)&&x.repairingIds?.length&&x.progress>0,150);if(t)fire(()=>shiftGen(t,-2));}}
  }),
  gatekeeper_protocol: killer("While you are within 220 units of an Exit Gate, Survivors open that Gate 15% more slowly. The other Gate is unaffected unless it is also within range.", {
    factors:{gatePressure:({a,c})=>dist(a,c.gate)<=220 ? .85 : 1}
  }),
  blackout_clause: killer("A damaged Generator is monitored for 18 seconds. The first Survivor to resume repairs there is revealed for 5 seconds. 25-second cooldown after damaging.", {
    cooldown:25,events:{kick:({g,a,c,fire})=>fire(()=>mark(g,a,c.gen,"blackout_clause",18)),repair_start:({g,a,c})=>{if(originalMarked(g,c.gen,"blackout_clause")){delete c.gen.originalPerkMarks.blackout_clause;reveal(g,a,c.survivor,"blackout_clause",5);}}}
  }),
  rust_and_ruin: killer("Damaging a Generator with less than 35% progress removes 2.5 additional percentage points. 20-second cooldown.", {
    cooldown:20,events:{kick:({c,fire})=>c.before<35&&fire(()=>shiftGen(c.gen,-2.5))}
  }),
  last_barrier: killer("When the Exit Gates become powered, gain 30% faster Pallet breaking and Window vaulting for 20 seconds, once per Trial.", {
    limit:1,duration:20,events:{power:({fire})=>fire()},factors:{breakPallet:({active})=>active?1.30:1,vault:({active})=>active?1.30:1}
  }),
  false_start: killer("For the first 35 seconds of a Trial, Survivors repairing Generators alone within 250 units of you repair 12% more slowly. Does not block Generators.", {
    factors:{repairPressure:({g,a,c})=>g.time<=35&&c.gen?.repairingIds?.length===1&&dist(a,c.gen)<=250 ? .88 : 1}
  }),
  surgical_pressure: killer("After damaging a healthy Survivor so they become injured, apply Mangled for 20 seconds, reducing their healing speed by 25%. 28-second cooldown.", {
    cooldown:28,events:{hit:({g,c,fire})=>c.previous==="healthy"&&c.target.status==="injured"&&fire(()=>g.applyStatusEffect(c.target,"mangled",20))}
  }),
  fracture_point: killer("When a Pallet is dropped within 160 units without stunning you, vault Windows 25% faster for 10 seconds. 25-second cooldown.", {
    cooldown:25,duration:10,events:{pallet_drop:({a,c,fire})=>!c.stunned&&dist(a,c.pallet)<=160&&fire()},factors:{vault:({active,c})=>active&&c.type==="window"?1.25:1}
  }),
  generator_tax: killer("Damage three different Generators to remove 3 extra percentage points from the third. The collection then resets; repeat kicks on the same Generator do not grant credit.", {
    events:{kick:({s,c,fire})=>{s.ids||=[];if(!s.ids.includes(c.gen.id))s.ids.push(c.gen.id);if(s.ids.length>=3){fire(()=>shiftGen(c.gen,-3));s.ids=[];}s.stacks=s.ids.length;}}
  }),
  locked_out: killer("When the first Exit Gate opens, each other unopened Gate loses up to 10 percentage points of opening progress. Once per Trial.", {
    limit:1,events:{gate_open:({g,c,fire})=>fire(()=>{for(const gate of g.gates)if(gate!==c.gate&&!gate.open)gate.progress=Math.max(0,(gate.progress||0)-.10);})}
  }),
  pressure_spike: killer("When a Survivor fails a Generator Skill Check within 260 units, gain 5% movement speed for 5 seconds. 22-second cooldown.", {
    cooldown:22,duration:5,events:{skill_other:({a,c,fire})=>c.gen&&!c.success&&dist(a,c.gen)<=260&&fire()},factors:{killerMove:({active})=>active?1.05:1}
  }),
  iron_rebuke: killer("When a Survivor stuns you with a Pallet, reveal that Survivor's Aura for 6 seconds. 25-second cooldown.", {
    cooldown:25,events:{pallet_stun:({g,a,c,fire})=>fire(()=>reveal(g,a,c.target,"iron_rebuke",6))}
  }),
  wrecking_crew: killer("Breaking a Pallet removes 2 percentage points from the closest unattended unfinished Generator within 200 units. 20-second cooldown.", {
    cooldown:20,events:{pallet_break:({g,c,fire})=>{const t=closest(g.generators,c.pallet,x=>idleGen(x)&&x.progress>0,200);if(t)fire(()=>shiftGen(t,-2));}}
  }),
  hex_static: hex("When a Survivor fails a Generator Skill Check, reveal the closest other standing Survivor within 220 units of the Generator for 4 seconds. 25-second cooldown.", {
    cooldown:25,events:{skill_other:({g,a,c,fire})=>{if(!c.gen||c.success)return;const t=closest(g.survivors,c.gen,x=>x!==c.survivor&&standing(x),220);if(t)fire(()=>reveal(g,a,t,"hex_static",4));}}
  }),
  closed_circuit: killer("When at least two Survivors repair the same Generator within 240 units of you, their repair contributions are 12% slower.", {
    factors:{repairPressure:({a,c})=>c.gen?.repairingIds?.length>=2&&dist(a,c.gen)<=240 ? .88 : 1}
  }),
  triage_hunter: killer("When a Survivor completes healing another Survivor within 300 units of you, reveal the healer for 5 seconds. 25-second cooldown.", {
    cooldown:25,events:{heal_other:({g,a,c,fire})=>dist(a,c.survivor)<=300&&fire(()=>reveal(g,a,c.survivor,"triage_hunter",5))}
  }),
  pressure_bomb: killer("Damage a Generator at 70% progress or higher: up to two nearby unattended Generators within 300 units lose 2 percentage points each. 40-second cooldown.", {
    cooldown:40,events:{kick:({g,c,fire})=>{if(c.before<70)return;const targets=g.generators.filter(x=>x!==c.gen&&idleGen(x)&&x.progress>0&&dist(x,c.gen)<=300).sort((a,b)=>dist(a,c.gen)-dist(b,c.gen)).slice(0,2);if(targets.length)fire(()=>targets.forEach(t=>shiftGen(t,-2)));}}
  }),
  hex_dread: hex("A Survivor who completes a vault within 160 units of you repairs and heals 12% more slowly for 12 seconds. 25-second cooldown.", {
    cooldown:25,events:{survivor_vault:({g,a,c,fire})=>dist(a,c.target)<=160&&fire(()=>mark(g,a,c.target,"hex_dread",12))},
    factors:{repairPressure:({g,c})=>originalMarked(g,c.survivor,"hex_dread") ? .88 : 1,healPressure:({g,c})=>originalMarked(g,c.survivor,"hex_dread") ? .88 : 1}
  }),
  hard_reset: killer("When a Survivor fails a Generator Skill Check, extend its ordinary blocked period by 2 seconds, without replacing longer existing blocks. 30-second cooldown.", {
    cooldown:30,events:{skill_other:({g,c,fire})=>c.gen&&!c.success&&fire(()=>{c.gen.blockedUntil=Math.max(c.gen.blockedUntil||0,g.time+3.2);})}
  }),
  breach_protocol: killer("When you damage a Survivor within 150 units of a powered, unopened Exit Gate, that Gate loses 15 percentage points of opening progress. 35-second cooldown.", {
    cooldown:35,events:{hit:({g,c,fire})=>{if(!g.powerOn)return;const t=closest(g.gates,c.target,x=>!x.open&&x.progress>0,150);if(t)fire(()=>{t.progress=Math.max(0,t.progress-.15);});}}
  }),
});

export const ORIGINAL_HEX_IDS = Object.keys(ORIGINAL_PERKS).filter(id=>ORIGINAL_PERKS[id].hex);
export function originalEvent(g,a,event,c={}) {
  for(const id of mod(g,a)?.originalPerks||[]) {
    const rule=ORIGINAL_PERKS[id], handler=rule?.events?.[event];
    if(!handler||!originalEquipped(g,a,id))continue;
    const s=stateFor(a,id);
    const fire=(apply=()=>{},duration=rule.duration||0)=>{
      if(g.time<(s.readyAt||0)||(rule.limit&&(s.uses||0)>=rule.limit))return false;
      if(apply()===false)return false;
      s.uses=(s.uses||0)+1;
      s.readyAt=g.time+(rule.cooldown||0);
      s.activeUntil=g.time+duration;
      if(a.isPlayer)g.showPlayerFeedback?.(id.replace(/^hex_/,"Hex: ").replaceAll("_"," ").replace(/\b\w/g,ch=>ch.toUpperCase())+" activated","success");
      return true;
    };
    handler({g,a,s,c,fire});
  }
}
const DEFAULT_BOUNDS=[.2,2];
const FACTOR_BOUNDS={killerMove:[.9,1.12],repair:[.75,1.35],heal:[.65,1.45],vault:[.8,1.35],breakPallet:[.8,1.35],skillZone:[.7,1.5],killerSkillZone:[.70,1],repairPressure:[.78,1],healPressure:[.78,1]};
export function originalFactor(g,a,channel,c={}) {
  const ids=mod(g,a)?.originalPerks;
  if(!ids?.length)return 1;
  let factor=1;
  for(const id of ids) {
    const fn=ORIGINAL_PERKS[id]?.factors?.[channel];
    if(fn&&originalEquipped(g,a,id))factor*=fn({g,a,c,s:stateOf(a,id)||{},active:originalActive(g,a,id)});
  }
  const [min,max]=channel==="survivorMove" ? [.75,c.running?1.12:1.30] : FACTOR_BOUNDS[channel]||DEFAULT_BOUNDS;
  return Math.max(min,Math.min(max,factor));
}
export function originalFlag(g,a,flag,c={}) {
  return (mod(g,a)?.originalPerks||[]).some(id=>{
    const fn=ORIGINAL_PERKS[id]?.flags?.[flag];
    return fn&&originalEquipped(g,a,id)&&fn({g,a,c,s:stateOf(a,id)||{},active:originalActive(g,a,id)});
  });
}
export function originalHasGreat(g,a) { return (mod(g,a)?.originalPerks||[]).some(id=>ORIGINAL_PERKS[id]?.great&&originalEquipped(g,a,id)); }
const killerRevealIds=["predator_instinct","hex_last_light","keen_senses","chain_hunt","blackout_clause","iron_rebuke","hex_static","triage_hunter"];
export function originalKillerAura(g,k,s) {
  return standing(s)&&!!mod(g,k)?.originalPerks?.length&&(killerRevealIds.some(id=>originalMarked(g,s,id))||originalFlag(g,k,"healingAura",{target:s}));
}
export function originalSurvivorAura(g,s) {
  return !s?.statusEffects?.oblivious&&!s?.statusEffects?.blindness&&originalFlag(g,s,"killerAura");
}
export function originalRegression(g,gen) {
  return Math.min(.45,(originalMarked(g,gen,"hex_overgrowth") ? .25 : 0)+(gen.regressing&&originalMarked(g,gen,"scorched_circuit") ? .30 : 0));
}
export function originalPerkHUD(g,a,id) {
  const rule=ORIGINAL_PERKS[id];if(!rule)return null;
  const s=stateOf(a,id)||{},active=originalActive(g,a,id);
  const spent=(rule.limit||0)>0&&(s.uses||0)>=rule.limit;
  return {original:true,active,spent,disabled:!originalEquipped(g,a,id),cooldownTotal:rule.cooldown||0,cooldownRemaining:active?0:Math.max(0,(s.readyAt||0)-g.time),stacks:s.stacks||0};
}
