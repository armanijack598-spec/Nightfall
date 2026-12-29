import assert from "node:assert/strict";
import { createServer } from "vite";

globalThis.navigator ||= { userAgent: "Nightfall essential map integrity check" };
const vite = await createServer({
  configFile: "./vite.config.js",
  server: { middlewareMode: true },
  appType: "custom",
});

try {
  const [{ Game }, { Input }, { getSpawnReachableTiles, getAuthoredMapCatalog, createArenaLayout, measureHookCoverage, measureResourceBypass, CHASE_BYPASS_LIMIT, AUTHORED_HOOK_COUNT }] = await Promise.all([
    vite.ssrLoadModule("/src/game/Game.js"),
    vite.ssrLoadModule("/src/game/input.js"),
    vite.ssrLoadModule("/src/game/authoredMaps.js"),
  ]);
  const { buildMap } = await vite.ssrLoadModule("/src/game/navigation.js");
  const maps = getAuthoredMapCatalog();
  assert.ok(maps.length > 0, "At least one authored map must be registered");

  const worst={p95:0,max:0,unavailableMax:0,bypass:0,minLoopApproaches:4};
  for (const map of maps) {
    const signatures=new Set();
    for (let i=1;i<=16;i++) {
      const seed=i*2654435761>>>0;
      const layout=createArenaLayout(map.id,seed),grid=buildMap(layout);
      const blocked=new Set(layout.lockers.map(p=>`${p.x},${p.y}`));
      const coverage=measureHookCoverage(grid,layout.hooks,blocked);
      assert.equal(layout.hooks.length,AUTHORED_HOOK_COUNT);
      assert.ok(coverage.p95<=18 && coverage.max<=28, `${map.name}: hook walk coverage (p95=${coverage.p95}, max=${coverage.max})`);
      assert.ok(coverage.reachable>=4500, "Hook network must cover the connected floor");
      const reachable=getSpawnReachableTiles(grid,layout);
      assert.ok([...reachable].every(k=>blocked.has(k)||coverage.distances[Number(k.split(",")[1])*grid.width+Number(k.split(",")[0])]>=0),"All spawn-connected non-locker floor must have a hook route");
      worst.p95=Math.max(worst.p95,coverage.p95);worst.max=Math.max(worst.max,coverage.max);
      // Removing any single hook models an occupied or unavailable hook.
      for(let j=0;j<layout.hooks.length;j++){
        const fallback=measureHookCoverage(grid,layout.hooks.filter((_,k)=>k!==j),blocked);
        assert.equal(fallback.reachable,coverage.reachable,"One unavailable hook must not strand any floor");
        assert.ok(fallback.max<=40,`${map.name}: occupied-hook fallback ${fallback.max} tiles`);
        worst.unavailableMax=Math.max(worst.unavailableMax,fallback.max);
      }
      for(const p of [...layout.pallets,...layout.windows]){
        const bypass=measureResourceBypass(grid,p,blocked);
        assert.ok(bypass>=4&&bypass<=CHASE_BYPASS_LIMIT,`${map.name} seed ${seed}: invalid resource bypass ${bypass}`);
        worst.bypass=Math.max(worst.bypass,bypass);
      }
      // Check coverage even with every pallet dropped, using the same blockers
      // that live navigation uses.
      const dropped=new Set([...blocked,...layout.pallets.map(p=>`${p.x},${p.y}`)]);
      const underPressure=measureHookCoverage(grid,layout.hooks,dropped);
      assert.ok(underPressure.reachable>=coverage.reachable-layout.pallets.length,"Dropped pallets must not isolate floor from hooks");
      assert.ok(underPressure.p95<=19&&underPressure.max<=30,`${map.name}: dropped-pallet hook coverage ${underPressure.p95}/${underPressure.max}`);
      // Isolated loop ratings are only estimates. Verify their physical entries
      // in the full live arena, after every pallet has been dropped.
      for(const loop of layout.loopTiles){
        const sides=[[],[],[],[]];
        for(let x=loop.x;x<loop.x+loop.w;x++){
          sides[0].push([x,loop.y-1]);sides[2].push([x,loop.y+loop.h]);
        }
        for(let y=loop.y;y<loop.y+loop.h;y++){
          sides[1].push([loop.x+loop.w,y]);sides[3].push([loop.x-1,y]);
        }
        const open=sides.filter(side=>side.some(([x,y])=>x>0&&y>0&&x<grid.width-1&&y<grid.height-1&&underPressure.distances[y*grid.width+x]>=0)).length;
        assert.ok(open>=3,`${map.name} loop ${loop.id+1}: only ${open} usable approach sides with pallets dropped`);
        worst.minLoopApproaches=Math.min(worst.minLoopApproaches,open);
      }
      assert.ok(layout.mapMetrics.chaseResourceSectorCoverage>=5,"Resources must cover at least five map sectors");
      const signature=JSON.stringify([layout.generators,layout.hooks,layout.pallets,layout.windows,layout.gates]);
      signatures.add(signature);
      if(i===1)assert.deepEqual(createArenaLayout(map.id,seed),layout,"An explicit map seed must reproduce placements exactly");
    }
    assert.equal(signatures.size,16,"Different match seeds must vary placements");
    console.log(`PASS: ${map.name} — 16 seeded resource, hook and blocked-route layouts`);
  }
  console.log("PASS: 64 seeded layouts, route maxima:",worst);
  const input = new Input();
  const audio = new Proxy({}, {
    get: (_target, key) => key === "ctx" || key === "ambientNodes" ? null : () => {},
  });

  for (const [index, authoredMap] of maps.entries()) {
    const game = new Game({
      canvas: null,
      config: {
        mode: "survivor",
        killerType: "stalker",
        mapId: authoredMap.id,
        perks: [],
        addons: [],
        killerAddons: [],
        simulationAI: true,
      },
      input,
      audio,
      settings: { sound: false, debug: false },
      onSnapshot: () => {},
      onEnd: () => {},
    });

    try {
      assert.equal(game.layout.mapId, authoredMap.id, `Requested authored map ${authoredMap.id} must be the map generated`);
      assert.ok(game.map.width > 0 && game.map.height > 0, `${authoredMap.name}: map dimensions must be valid`);
      assert.equal(game.survivors.length, 4, `${authoredMap.name}: match must create four survivors`);
      assert.ok(game.killer, `${authoredMap.name}: match must create a killer`);
      assert.equal(game.generators.length, 7, `${authoredMap.name}: match must create seven generators`);
      assert.equal(game.gates.length, 2, `${authoredMap.name}: match must create two exit gates`);
      assert.ok(game.layout.hooks.length >= 1, `${authoredMap.name}: at least one hook placement must exist`);

      const reachable = getSpawnReachableTiles(game.map, game.layout);
      assert.ok(reachable.size > 0, `${authoredMap.name}: survivor spawn must connect to walkable floor`);

      for (const [kind, placements] of Object.entries({
        generators: game.layout.generators,
        hooks: game.layout.hooks,
        gates: game.layout.gates,
      })) {
        assert.ok(Array.isArray(placements) && placements.length > 0, `${authoredMap.name}: ${kind} placements must exist`);
        for (const placement of placements) {
          assert.ok(Number.isFinite(placement.x) && Number.isFinite(placement.y), `${authoredMap.name}: ${kind} coordinates must be finite`);
          assert.ok(placement.x >= 0 && placement.y >= 0 && placement.x < game.map.width && placement.y < game.map.height,
            `${authoredMap.name}: ${kind} placement must be inside map bounds`);
        }
      }

      console.log(`PASS ${index + 1}/${maps.length}: ${authoredMap.name} — generated, connected spawn area, objectives and exits valid`);
    } finally {
      game.destroy();
    }
  }

  console.log(`Essential map integrity passed for all ${maps.length} authored maps.`);
} finally {
  await vite.close();
}
