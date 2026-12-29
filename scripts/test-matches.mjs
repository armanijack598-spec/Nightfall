import assert from "node:assert/strict";
import { createServer } from "vite";

globalThis.navigator ||= { userAgent: "Nightfall CI simulation" };
const vite = await createServer({ configFile: "./vite.config.js", server: { middlewareMode: true }, appType: "custom" });
const [{ Game }, { Input }, { ALL_PERKS, ADDON_CATALOGUE, KILLER_ADDONS }, { getSpawnReachableTiles, getAuthoredMapCatalog, AUTHORED_HOOK_COUNT }] = await Promise.all([
  vite.ssrLoadModule("/src/game/Game.js"),
  vite.ssrLoadModule("/src/game/input.js"),
  vite.ssrLoadModule("/src/game/perks.js"),
  vite.ssrLoadModule("/src/game/authoredMaps.js"),
]);
const perkName = (id) => ALL_PERKS.find((item) => item.id === id)?.name || id;
const addonName = (id) => [...ADDON_CATALOGUE, ...KILLER_ADDONS].find((item) => item.id === id)?.name || id;
const permanentMaps = getAuthoredMapCatalog();
assert.ok(permanentMaps.length > 0, `The authored map catalog must contain at least one map; found ${permanentMaps.length}`);
assert.ok(permanentMaps.every((map) => map.authored && map.theme && map.description), "Each arena must have a fixed authored identity and theme");
const STEP = 1 / 30;
const MATCHES = Math.max(5, permanentMaps.length, Number(process.env.BALANCE_MATCHES) || 0);
// Guarantee every authored map is exercised at least once in the CI simulation.
const balanceEvaluation = Boolean(process.env.BALANCE_MATCHES);
const MAX_SECONDS = balanceEvaluation ? 900 : 300;
const killerTypes = ["stalker", "trapper", "infector"];
const results = [];
const replays = [];
const audio = new Proxy({}, { get: (_target, key) => key === "ctx" || key === "ambientNodes" ? null : () => {} });
const input = new Input();
// Common metric for both old and new map revisions, ignoring dynamic pallet drops.
function hookWalkCoverage(game) {
  const {width:w,height:h}=game.map, n=w*h, distances=new Int16Array(n).fill(-1),queue=[];
  const blocked=new Set(game.layout.lockers.map(p=>p.y*w+p.x));
  for(const p of game.layout.hooks){const i=p.y*w+p.x;distances[i]=0;queue.push(i);}
  for(let j=0;j<queue.length;j++){
    const i=queue[j],x=i%w,y=Math.floor(i/w);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const xx=x+dx,yy=y+dy,k=yy*w+xx;
      if(xx<=0||yy<=0||xx>=w-1||yy>=h-1||distances[k]>=0||blocked.has(k)||game.map.tileAt(xx,yy)!==0)continue;
      distances[k]=distances[i]+1;queue.push(k);
    }
  }
  const values=queue.map(i=>distances[i]).sort((a,b)=>a-b);
  return {hookMeanWalkTiles:values.reduce((a,b)=>a+b,0)/Math.max(1,values.length),hookP95WalkTiles:values[Math.floor(values.length*.95)],hookMaxWalkTiles:values.at(-1)};
}


for (let i = 0; i < MATCHES; i++) {
  const mode = (balanceEvaluation ? Math.floor(i / (permanentMaps.length * killerTypes.length)) : i) % 2 === 0 ? "survivor" : "killer";
  const killerType = killerTypes[(balanceEvaluation ? Math.floor(i / permanentMaps.length) : i) % killerTypes.length];
  const seed = ((Number(process.env.BALANCE_SEED) || 12345) + i) >>> 0;
  let rng = seed;
  Math.random = () => { rng = (Math.imul(1664525, rng) + 1013904223) >>> 0; return rng / 4294967296; };
  const started = performance.now();
  const game = new Game({
    canvas: null,
    config: { mode, killerType, mapId: permanentMaps[i % permanentMaps.length].id, perks: [], addons: [], killerAddons: [], simulationAI: true, fullMatchEvaluation: balanceEvaluation },
    input,
    audio,
    settings: { sound: false, debug: false },
    onSnapshot: () => {},
    onEnd: () => {},
  });
  assert.equal(game.survivors.length, 4, "Each match should create four Survivors");
  assert.ok(game.killer, "Each match should create a Killer");
  assert.ok(permanentMaps.some((map) => map.id === game.layout.mapId), `Each match must use one of the ${permanentMaps.length} maps in the authored catalog`);
  assert.ok(game.layout.mapName, "Every permanent map must have a stable name");
  assert.ok(game.layout.mapMetrics?.objectiveSectorCoverage >= 5, "Objectives must span at least five map sectors");
  assert.ok(game.layout.mapMetrics?.loopSectorCoverage >= 5, "Chase loops must span at least five map sectors");
  assert.ok(game.layout.mapMetrics?.chaseBudgetScore >= 0, "Every randomized layout must receive a regional chase-resource budget score");
  assert.ok(game.layout.mapMetrics?.chaseResourceSectorCoverage >= 3, "Pallets and windows must be spread across multiple sectors");
  assert.ok(game.layout.placementSockets?.pallets?.length >= 6 && game.layout.placementSockets?.windows?.length >= 4, "Handcrafted maps must expose valid chase-resource placement sockets");
  assert.ok(game.layout.placementSockets?.generators?.length >= 7 && game.layout.placementSockets?.hooks?.length >= 9, "Handcrafted maps must expose objective and hook placement sockets");
  assert.equal(game.layout.generators.length, 7, "Every base map must receive seven randomized generators");
  // The shared comparison harness must still be able to run the nine-hook baseline.
  const coveredHooks = Number.isFinite(game.layout.mapMetrics?.hookP95WalkTiles);
  assert.equal(game.layout.hooks.length, coveredHooks ? (AUTHORED_HOOK_COUNT ?? 14) : 9, "Authored hook count must match the layout revision");
  if (coveredHooks) {
    assert.ok(game.layout.mapMetrics.hookP95WalkTiles <= 24, "95% of reachable floor must have a hook within 24 walking tiles");
    assert.ok(game.layout.mapMetrics.hookMaxWalkTiles <= 36, "No reachable floor should have a hook more than 36 walking tiles away");
  }
  assert.equal(game.layout.lockers.length, 4, "Every base map must receive four randomized lockers");
  assert.equal(game.layout.removalStations.length, 4, "Every base map must receive four removal stations");
  assert.equal(game.layout.gates.length, 2, "Every base map must receive two exit gates");
  assert.equal(game.generators.length, 7, "Each match should create seven generators");
  assert.ok(game.pallets.length >= 6, "Each match should create a playable pallet layout");
  assert.ok(game.windows.length >= 4, "Each match should create windows");
  const spawnReachable = getSpawnReachableTiles(game.map, game.layout);
  assert.ok(spawnReachable.size > 0, "Survivor spawn must have a reachable floor region");
  assert.ok(game.layout.loopTiles?.some((tile) => tile.type === "long_wall") && game.layout.loopTiles?.some((tile) => tile.type === "L") && game.layout.loopTiles?.some((tile) => tile.type === "U") && game.layout.loopTiles?.some((tile) => tile.type === "jungle_gym"), "Each handcrafted map must include the four core loop families");
  for (const pallet of game.layout.pallets) {
    assert.equal(game.map.tileAt(pallet.x,pallet.y), 0, "Pallet must occupy floor");
    assert.ok(spawnReachable.has(`${pallet.x},${pallet.y}`), "Pallet must be reachable from the spawn-connected area");
    if (pallet.dir === "v") {
      assert.equal(game.map.tileAt(pallet.x,pallet.y-1), 1, `Vertical pallet must have a north wall (map=${game.layout.mapName}, seed=${game.layout.mapSeed}, pallet=${pallet.x},${pallet.y})`);
      assert.equal(game.map.tileAt(pallet.x,pallet.y+1), 1, `Vertical pallet must have a south wall (map=${game.layout.mapName}, seed=${game.layout.mapSeed}, pallet=${pallet.x},${pallet.y}, north=${game.map.tileAt(pallet.x,pallet.y-1)}, south=${game.map.tileAt(pallet.x,pallet.y+1)}, west=${game.map.tileAt(pallet.x-1,pallet.y)}, east=${game.map.tileAt(pallet.x+1,pallet.y)}, nearbyWindows=${JSON.stringify(game.layout.windows.filter((w) => Math.abs(w.x-pallet.x) <= 1 && Math.abs(w.y-(pallet.y+1)) <= 1))})`);
      assert.equal(game.map.tileAt(pallet.x-1,pallet.y), 0, "Vertical pallet must have a west crossing lane");
      assert.equal(game.map.tileAt(pallet.x+1,pallet.y), 0, "Vertical pallet must have an east crossing lane");
      assert.ok(spawnReachable.has(`${pallet.x-1},${pallet.y}`) && spawnReachable.has(`${pallet.x+1},${pallet.y}`), "Both vertical pallet crossing lanes must be reachable");
    } else {
      assert.equal(game.map.tileAt(pallet.x-1,pallet.y), 1, "Horizontal pallet must have a west wall");
      assert.equal(game.map.tileAt(pallet.x+1,pallet.y), 1, "Horizontal pallet must have an east wall");
      assert.equal(game.map.tileAt(pallet.x,pallet.y-1), 0, "Horizontal pallet must have a north crossing lane");
      assert.equal(game.map.tileAt(pallet.x,pallet.y+1), 0, "Horizontal pallet must have a south crossing lane");
      assert.ok(spawnReachable.has(`${pallet.x},${pallet.y-1}`) && spawnReachable.has(`${pallet.x},${pallet.y+1}`), "Both horizontal pallet crossing lanes must be reachable");
    }
  }
  for (const window of game.layout.windows) {
    assert.equal(game.map.tileAt(window.x,window.y), 2, "Window must occupy a single wall opening");
    if (window.axis === "v") {
      assert.equal(game.map.tileAt(window.x-1,window.y), 1, "Vertical window must have a west support wall");
      assert.equal(game.map.tileAt(window.x+1,window.y), 1, "Vertical window must have an east support wall");
      assert.equal(game.map.tileAt(window.x,window.y-1), 0, "Vertical window must have a north crossing lane");
      assert.equal(game.map.tileAt(window.x,window.y+1), 0, "Vertical window must have a south crossing lane");
    } else {
      assert.equal(game.map.tileAt(window.x,window.y-1), 1, "Horizontal window must have a north support wall");
      assert.equal(game.map.tileAt(window.x,window.y+1), 1, "Horizontal window must have a south support wall");
      assert.equal(game.map.tileAt(window.x-1,window.y), 0, "Horizontal window must have a west crossing lane");
      assert.equal(game.map.tileAt(window.x+1,window.y), 0, "Horizontal window must have an east crossing lane");
    }
  }
  for (let a=0;a<game.layout.windows.length;a++) for (let b=a+1;b<game.layout.windows.length;b++) {
    assert.ok(Math.hypot(game.layout.windows[a].x-game.layout.windows[b].x,game.layout.windows[a].y-game.layout.windows[b].y)>=7, "Windows must not spawn as adjacent duplicates");
  }


  const hookCoverage = hookWalkCoverage(game);
  let chaseSeconds = 0, stunSeconds = 0, chaseEpisodes = 0, stunEpisodes = 0;
  let wasChasing = false, wasStunned = false;
  let steps = 0;
  const pendingVaults = new Map();
  let measuredVaults = 0, vaultSeparationTotal = 0, beneficialVaults = 0;
  const approachedPallets = new Set(), droppedPallets = new Set();
  let palletThreatSeconds = 0, palletDropDistanceTotal = 0;
  let nextCapture = 0;
  const frames = [];
  const events = [];
  let seenMessages = 0;
  const maxSteps = Math.ceil(MAX_SECONDS / STEP);
  while (!game.ended && steps < maxSteps) {
    const standingBefore = game.pallets.filter(p => p.state === "up");
    game.update(STEP);
    for (const p of standingBefore) {
      const kd = Math.hypot(p.x - game.killer.x, p.y - game.killer.y);
      const near = game.survivors.some(s => ["healthy","injured"].includes(s.status) && Math.hypot(p.x-s.x,p.y-s.y) < 46);
      if (near && kd < 175) approachedPallets.add(p.id);
      if (near && kd < 75) palletThreatSeconds += STEP;
      if (p.state !== "up") { droppedPallets.add(p.id); palletDropDistanceTotal += kd; }
    }
    for (const s of game.survivors) {
      const separation = Math.hypot(s.x - game.killer.x, s.y - game.killer.y);
      if (s.vault && !pendingVaults.has(s.id)) pendingVaults.set(s.id, { separation, due: null });
      const sample = pendingVaults.get(s.id);
      if (!sample) continue;
      if (!s.vault && sample.due === null) sample.due = game.time + 1;
      if (sample.due !== null && game.time >= sample.due) {
        if (s.status === "healthy" || s.status === "injured") {
          const gain = separation - sample.separation;
          measuredVaults++; vaultSeparationTotal += gain; if (gain > 0) beneficialVaults++;
        }
        pendingVaults.delete(s.id);
      }
    }
    const chasing = game.killer.ai?.state === "chase";
    const stunned = game.killer.status === "stunned";
    if (chasing) { chaseSeconds += STEP; if (!wasChasing) chaseEpisodes++; }
    if (stunned) { stunSeconds += STEP; if (!wasStunned) stunEpisodes++; }
    wasChasing = chasing; wasStunned = stunned;
    steps++;
    if (game.time >= nextCapture || game.ended) {
      frames.push({
        t: Number(game.time.toFixed(2)),
        killer: { x: game.killer.x, y: game.killer.y, facing: game.killer.facing, status: game.killer.status, carryingId: game.killer.carryingId },
        survivors: game.survivors.map((s) => ({ id: s.id, name: s.name, x: s.x, y: s.y, facing: s.facing, status: s.status, infection: Math.round(s.infection || 0), hookStage: s.hookStage || 0, inLocker: !!s.inLockerId, stats: { ...(s.stats || {}) } })),
        killerStats: { ...(game.killer.stats || {}) },
        generators: game.generators.map((g) => ({ id: g.id, progress: Math.round(g.progress * 10) / 10, repaired: !!g.repaired })),
        pallets: game.pallets.map((p) => ({ id: p.id, state: p.state })),
        gates: game.gates.map((g) => ({ id: g.id, progress: Math.round(g.progress * 10) / 10, open: !!g.open })),
        gensDone: game.gensDone,
      });
      nextCapture = game.time + 0.5;
    }
    while (seenMessages < game.messages.length) {
      const message = game.messages[seenMessages++];
      events.push({ t: Number((message.t || game.time).toFixed(2)), text: message.text || message.message || String(message) });
    }
  }

  assert.ok(frames.length > 0, "Each replay must contain captured frames");
  for (const frame of frames) {
    assert.ok(frame.killerStats && typeof frame.killerStats === "object", "Each replay frame must preserve killer telemetry");
    assert.ok(frame.survivors.every((survivor) => survivor.stats && typeof survivor.stats === "object"), "Each replay frame must preserve per-survivor telemetry");
  }
  const result = game.result;
  assert.equal(Boolean(result), Boolean(game.ended), "Ended matches must have a result; unfinished matches must not");
  if (!result) console.warn(JSON.stringify({ diagnostic: "simulation-timeout", seed, mapId: game.layout.mapId, mode, killer: killerType, time: game.time, gensDone: game.gensDone, survivors: game.survivors.map(s => ({ id: s.id, status: s.status, x: s.x, y: s.y })), killerState: game.killer.ai?.state }));
  if (result) {
    if (balanceEvaluation) assert.equal(game.survivors.filter(s => s.status === 'escaped' || s.status === 'sacrificed').length, 4, 'Full evaluation must resolve every survivor');
  assert.equal(result.mapId, game.layout.mapId, "Match result must retain the selected authored map ID");
  assert.equal(result.mapName, game.layout.mapName, "Match result must retain the authored map name");
  assert.equal(result.mapTheme, game.layout.theme || game.layout.mapTheme || null, "Match result must retain the authored map theme");
  assert.ok(result.playerStats && typeof result.playerStats === "object", "Match result must include player statistics");
  assert.ok(result.killerStats && ["hits", "hooks", "kicks", "palletsBroken", "trapsPlaced", "trapsTriggered", "downs", "sacrifices", "powerUses"].every((key) => typeof result.killerStats[key] === "number"), "Match result must preserve the killer's real gameplay statistics");
  assert.ok(result.survivors.every((survivor) => survivor.stats && ["repaired", "rescued", "healed", "vaults", "stuns", "abilityUses"].every((key) => typeof survivor.stats[key] === "number")), "Match result must preserve each survivor's real gameplay statistics");
  }
  const originalPerkUsage = {};
  for (const actor of [...game.survivors, game.killer]) {
    const mods = actor.kind === "survivor" && actor.isPlayer ? game.playerMods : actor.mods;
    for (const id of mods?.originalPerks || []) {
      const counts = originalPerkUsage[id] ||= { equippedActors: 0, eventActivations: 0 };
      counts.equippedActors++;
      counts.eventActivations += actor.originalPerkStates?.[id]?.uses || 0;
    }
  }
  const row = {
    originalPerkUsage,
    match: i + 1,
    seed, seedGroup: Number(process.env.BALANCE_SEED) || 12345, mapId: game.layout.mapId,
    ...Object.fromEntries(["checks","blocked","approaches","abandoned"].map(k => ["palletNav" + k[0].toUpperCase() + k.slice(1), game.survivors.some(s => s.ai?.palletDiagnostics) ? game.survivors.reduce((n,s) => n + (s.ai?.palletDiagnostics?.[k] || 0),0) : null])),
    chaseSeconds, stunSeconds, chaseEpisodes, stunEpisodes,
    measuredVaults, beneficialVaults, vaultSeparationTotal,
    palletApproaches: approachedPallets.size, palletDrops: droppedPallets.size, palletThreatSeconds,
    meanPalletDropDistance: droppedPallets.size ? palletDropDistanceTotal / droppedPallets.size : null,
    meanVaultSeparationGain: measuredVaults ? vaultSeparationTotal / measuredVaults : null,
    meanChaseSeconds: chaseEpisodes ? chaseSeconds / chaseEpisodes : null,
    meanStunSeconds: stunEpisodes ? stunSeconds / stunEpisodes : null,
    mode,
    killer: killerType,
    ended: game.ended,
    outcome: result?.playerOutcome || "simulation-timeout",
    winner: result?.winner || "none",
    simulatedSeconds: Number((steps * STEP).toFixed(1)),
    generatorsCompleted: game.gensDone,
    kills: game.survivors.filter((s) => s.status === "sacrificed").length,
    escapes: game.survivors.filter((s) => s.status === "escaped").length,
    ...hookCoverage,
    hookCount: game.hooks.length,
    killerPowerUses: game.killer.stats.powerUses || 0,
    rushAttacks: game.killer.stats.rushAttacks || 0,
    rushMobilityUses: game.killer.stats.rushMobilityUses || 0,
    rushHits: game.killer.stats.rushHits || 0,
    rushMisses: game.killer.stats.rushMisses || 0,
    killerTrapsPlaced: game.killer.stats.trapsPlaced || 0,
    killerHits: game.killer.stats.hits || 0,
    killerHooks: game.killer.stats.hooks || 0,
    killerDowns: game.killer.stats.downs || 0,
    killerPalletsBroken: game.killer.stats.palletsBroken || 0,
    killerGensKicked: game.killer.stats.kicks || 0,
    survivorRepairs: game.survivors.reduce((sum, s) => sum + (s.stats.repaired || 0), 0),
    survivorRescues: game.survivors.reduce((sum, s) => sum + (s.stats.rescued || 0), 0),
    survivorHeals: game.survivors.reduce((sum, s) => sum + (s.stats.healed || 0), 0),
    survivorVaults: game.survivors.reduce((sum, s) => sum + (s.stats.vaults || 0), 0),
    survivorStuns: game.survivors.reduce((sum, s) => sum + (s.stats.stuns || 0), 0),
    survivorAbilityUses: game.survivors.reduce((sum, s) => sum + (s.stats.abilityUses || 0), 0),
    survivorPerks: [...(game.playerSurvivor?.perkIds || [])],
    survivorPerkNames: (game.playerSurvivor?.perkIds || []).map(perkName),
    survivorAddons: [...(game.playerSurvivor?.addonIds || [])],
    survivorAddonNames: (game.playerSurvivor?.addonIds || []).map(addonName),
    killerPerks: [...(game.killer?.perkIds || [])],
    killerPerkNames: (game.killer?.perkIds || []).map(perkName),
    killerAddons: [...(game.killer?.addonIds || [])],
    killerAddonNames: (game.killer?.addonIds || []).map(addonName),
    runtimeMs: Math.round(performance.now() - started)
  };
  for (let frameIndex = 1; frameIndex < frames.length; frameIndex++) {
    const before = frames[frameIndex - 1];
    const after = frames[frameIndex];
    for (const survivor of after.survivors) {
      const old = before.survivors.find((item) => item.id === survivor.id);
      if (old && old.status !== survivor.status) events.push({ t: after.t, text: survivor.name + ': ' + old.status + ' → ' + survivor.status });
    }
    for (const generator of after.generators) {
      const old = before.generators.find((item) => item.id === generator.id);
      if (old && !old.repaired && generator.repaired) events.push({ t: after.t, text: 'Generator ' + generator.id + ' completed' });
    }
    for (const pallet of after.pallets) {
      const old = before.pallets.find((item) => item.id === pallet.id);
      if (old && old.state !== pallet.state) events.push({ t: after.t, text: 'Pallet ' + pallet.id + ': ' + pallet.state });
    }
    for (const gate of after.gates) {
      const old = before.gates.find((item) => item.id === gate.id);
      if (old && !old.open && gate.open) events.push({ t: after.t, text: gate.id + ' opened' });
    }
  }
  results.push(row);
  replays.push({
    match: i + 1, mode, killer: killerType,
    result: row,
    map: { width: game.map.width, height: game.map.height, grid: Array.from(game.map.grid), layout: game.layout },
    frames, events,
    loadouts: {
      playerSurvivor: { perks: [...(game.playerSurvivor?.perkIds || [])], perkNames: (game.playerSurvivor?.perkIds || []).map(perkName), addons: [...(game.playerSurvivor?.addonIds || [])], addonNames: (game.playerSurvivor?.addonIds || []).map(addonName) },
      killer: { perks: [...(game.killer?.perkIds || [])], perkNames: (game.killer?.perkIds || []).map(perkName), addons: [...(game.killer?.addonIds || [])], addonNames: (game.killer?.addonIds || []).map(addonName) },
      survivors: game.survivors.map((survivor) => ({ name: survivor.name, perks: [...(survivor.perkIds || [])], addons: [...(survivor.addonIds || [])] })),
    },
  });
  game.destroy();
  console.log(JSON.stringify(row));
}

// Passive/conditional perks can contribute without triggering an event; zero
// activations must not be interpreted as zero gameplay value.
const originalPerkUsage = {};
for (const row of results) for (const [id, usage] of Object.entries(row.originalPerkUsage)) {
  const counts = originalPerkUsage[id] ||= { equippedMatches: 0, equippedActors: 0, eventActivations: 0 };
  counts.equippedMatches++;
  counts.equippedActors += usage.equippedActors;
  counts.eventActivations += usage.eventActivations;
}
const totalRuntime = results.reduce((sum, row) => sum + row.runtimeMs, 0);
const completed = results.filter((row) => row.ended).length;
const { mkdir, writeFile } = await import("node:fs/promises");
const reportDir = "reports";
await mkdir(reportDir, { recursive: true });
const csvColumns = [
  ["seed", "Seed"], ["mapId", "Map"], ["chaseSeconds", "Chase seconds"], ["stunSeconds", "Stun seconds"], ["chaseEpisodes", "Chase episodes"], ["stunEpisodes", "Stun episodes"], ["meanChaseSeconds", "Mean chase seconds"], ["meanStunSeconds", "Mean stun seconds"],
  ["match", "Match"], ["mode", "Mode"], ["killer", "Killer"],
  ["outcome", "Outcome"], ["winner", "Winner"], ["ended", "Ended normally"],
  ["generatorsCompleted", "Generators completed"], ["kills", "Kills"],
  ["escapes", "Escapes"], ["killerPowerUses", "Killer power uses"], ["rushAttacks", "Shadow Rush attacks"], ["rushMobilityUses", "Mobility dashes"], ["rushHits", "Shadow Rush hits"], ["rushMisses", "Shadow Rush misses"], ["killerTrapsPlaced", "Killer traps placed"], ["killerHits", "Killer hits"], ["killerHooks", "Killer hooks"], ["killerDowns", "Killer downs"], ["killerPalletsBroken", "Killer pallets broken"], ["killerGensKicked", "Killer gens kicked"], ["survivorAbilityUses", "Survivor active ability uses"], ["survivorRepairs", "Survivor repairs"], ["survivorRescues", "Survivor rescues"], ["survivorHeals", "Survivor heals"], ["survivorVaults", "Survivor vaults"], ["survivorStuns", "Survivor stuns"], ["simulatedSeconds", "Simulated seconds"],
  ["survivorPerks", "Survivor perks"], ["survivorAddons", "Survivor add-ons"],
  ["killerPerks", "Killer perks"], ["killerAddons", "Killer add-ons"],
  ["runtimeMs", "Runtime (ms)"],
];
const csvCell = (value) => {
  const cell = String(value ?? "");
  return /[",\n\r]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
};
const csv = [
  csvColumns.map(([, label]) => csvCell(label)).join(","),
  ...results.map((row) => csvColumns.map(([key]) => csvCell(row[key])).join(",")),
].join("\n") + "\n";
await writeFile(`${reportDir}/nightfall-match-metrics.csv`, csv);
const replayDir = `${reportDir}/replays`;
await mkdir(replayDir, { recursive: true });
const replayGeneratedAt = new Date().toISOString();
for (const replay of replays) {
  const number = String(replay.match).padStart(2, "0");
  await writeFile(`${replayDir}/match-${number}.json`, JSON.stringify({
    format: "nightfall-replay-match-v1",
    generatedAt: replayGeneratedAt,
    captureIntervalSeconds: 0.5,
    match: replay,
  }));
}
await writeFile(`${reportDir}/nightfall-match-metrics.json`, JSON.stringify({
  generatedAt: new Date().toISOString(),
  matchesSimulated: MATCHES,
  matchesCompletedNormally: completed,
  simulationTimeLimitSeconds: MAX_SECONDS,
  totalRunnerRuntimeMs: totalRuntime,
  originalPerkUsage,
  results,
}, null, 2) + "\n");
const report = [
  "# Nightfall automated match report",
  "",
  `- Matches simulated: ${MATCHES}`,
  `- Matches reaching a normal end state: ${completed}/${MATCHES}`,
  `- Simulation time limit: ${MAX_SECONDS}s per match`,
  `- Total runner time: ${(totalRuntime / 1000).toFixed(1)}s`,
  "",
  "| # | Mode | Killer | Result | Gens | Kills | Escapes | Sim time | Runtime |",
  "|---:|---|---|---|---:|---:|---:|---:|---:|",
  ...results.map((r) => `| ${r.match} | ${r.mode} | ${r.killer} | ${r.outcome} | ${r.generatorsCompleted} | ${r.kills} | ${r.escapes} | ${r.simulatedSeconds}s | ${r.runtimeMs}ms |`),
  "",
  "A timeout is recorded as a diagnostic result, not counted as a normal game completion.",
].join("\n");
console.log("\n" + report);
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFile } = await import("node:fs/promises");
  await appendFile(process.env.GITHUB_STEP_SUMMARY, report + "\n");
}
assert.equal(results.length, MATCHES, "All match records must be generated");
await vite.close();
if (!balanceEvaluation) assert.equal(completed, MATCHES, `All ${MATCHES} simulated matches must reach a normal end state within ${MAX_SECONDS}s; ${MATCHES - completed} timed out`);
