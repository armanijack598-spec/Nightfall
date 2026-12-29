import assert from "node:assert/strict";
import { createServer } from "vite";

globalThis.navigator ||= { userAgent: "Nightfall essential map integrity check" };
const vite = await createServer({
  configFile: "./vite.config.js",
  server: { middlewareMode: true },
  appType: "custom",
});

try {
  const [{ Game }, { Input }, { getSpawnReachableTiles, getAuthoredMapCatalog, createArenaLayout, measureHookCoverage, AUTHORED_HOOK_COUNT }] = await Promise.all([
    vite.ssrLoadModule("/src/game/Game.js"),
    vite.ssrLoadModule("/src/game/input.js"),
    vite.ssrLoadModule("/src/game/authoredMaps.js"),
  ]);
  const { buildMap } = await vite.ssrLoadModule("/src/game/navigation.js");
  const maps = getAuthoredMapCatalog();
  assert.ok(maps.length > 0, "At least one authored map must be registered");

  const random = Math.random;
  try {
    for (const map of maps) for (let i=1;i<=16;i++) {
      Math.random=()=>((i*2654435761>>>0)/4294967296);
      const layout=createArenaLayout(map.id),grid=buildMap(layout);
      const coverage=measureHookCoverage(grid,layout.hooks,new Set(layout.lockers.map(p=>`${p.x},${p.y}`)));
      assert.equal(layout.hooks.length,AUTHORED_HOOK_COUNT);
      assert.ok(coverage.p95<=24 && coverage.max<=36, `${map.name}: hook walk coverage (p95=${coverage.p95}, max=${coverage.max})`);
      assert.ok(coverage.reachable>=4500, "Hook network must cover the connected floor");
    }
  } finally {Math.random=random;}
  console.log("PASS: 64 seeded layouts satisfy walking-distance hook coverage");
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
