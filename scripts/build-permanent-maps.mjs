import { createServer } from "vite";
import { writeFile } from "node:fs/promises";

const vite = await createServer({ configFile: "./vite.config.js", server: { middlewareMode: true }, appType: "custom" });
try {
  const generator = await vite.ssrLoadModule("/src/game/mapGenerator.js");
  const maps = generator.generatePermanentMapAssets();
  const output = {
    version: 1,
    generatedAt: new Date().toISOString(),
    selection: "top-three-by-quality-score-from-all-candidate-seeds",
    maps,
  };
  await writeFile("src/game/permanentMaps.json", JSON.stringify(output));
  console.log("Generated permanent maps:", maps.map((map) => ({ id: map.id, name: map.name, score: map.score, seed: map.layout.mapSeed })));
} finally {
  await vite.close();
}
