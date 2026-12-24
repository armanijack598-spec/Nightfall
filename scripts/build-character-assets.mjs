import { NodeIO } from "@gltf-transform/core";
import { KHRONOS_EXTENSIONS } from "@gltf-transform/extensions";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const SOURCE = "https://raw.githubusercontent.com/NafisRayan/Animate-Rigged-Humanoid-No-Blender/main";
const BASE = "Universal Base Characters[Standard]/Universal Base Characters[Standard]/Base Characters/Godot - UE";
const UAL1 = "Universal Animation Library[Standard]/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb";
const UAL2 = "Universal Animation Library 2[Standard]/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb";
const LICENSES = [
  ["Universal Base Characters[Standard]/Universal Base Characters[Standard]/License_Standard.txt", "Universal Base Characters"],
  ["Universal Animation Library[Standard]/Universal Animation Library[Standard]/License.txt", "Universal Animation Library 1"],
  ["Universal Animation Library 2[Standard]/Universal Animation Library 2[Standard]/License.txt", "Universal Animation Library 2"]
];
const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);

function rawUrl(relative) {
  return SOURCE + "/" + relative.split("/").map(encodeURIComponent).join("/");
}
async function download(relative, destination) {
  let response;
  let lastError;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      response = await fetch(rawUrl(relative), { redirect: "follow", signal: AbortSignal.timeout(30000) });
      if (response.ok) break;
      lastError = new Error("HTTP " + response.status);
      if (response.status < 500 && response.status !== 429) break;
    } catch (error) {
      lastError = error;
    }
    if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 500 * (2 ** attempt)));
  }
  if (!response?.ok) throw new Error("Asset download failed after retries (" + (response?.status || lastError?.message || "network error") + "): " + relative);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length) throw new Error("Empty asset: " + relative);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, bytes);
  return bytes.length;
}
function copyAccessor(targetDoc, source) {
  const array = source.getArray();
  const accessor = targetDoc.createAccessor()
    .setType(source.getType())
    .setNormalized(source.getNormalized());
  if (array) accessor.setArray(array.slice());
  return accessor;
}
async function mergeCharacter(characterFile, animationFiles, outputFile) {
  const characterDoc = await io.read(characterFile);
  const characterRoot = characterDoc.getRoot();
  const characterNodes = new Map();
  for (const node of characterRoot.listNodes()) {
    if (node.getName()) characterNodes.set(node.getName(), node);
  }
  if (characterNodes.size < 60) throw new Error("Character rig is incomplete: " + characterNodes.size + " named nodes");
  console.log(path.basename(characterFile) + " rig node names: " + [...characterNodes.keys()].join(" | "));

  let mergedCount = 0;
  const names = new Set();
  for (const animationFile of animationFiles) {
    const animationDoc = await io.read(animationFile);
    const animationRoot = animationDoc.getRoot();
    const nodeMap = new Map();
    for (const node of animationRoot.listNodes()) {
      const target = characterNodes.get(node.getName());
      if (target) nodeMap.set(node, target);
    }
    if (nodeMap.size < 60) throw new Error("Animation skeleton does not match " + path.basename(characterFile) + ": " + nodeMap.size + " bones");

    for (const animation of animationRoot.listAnimations()) {
      const channels = [];
      for (const channel of animation.listChannels()) {
        const mappedNode = nodeMap.get(channel.getTargetNode());
        const sampler = channel.getSampler();
        if (mappedNode && sampler?.getInput() && sampler?.getOutput()) channels.push({ channel, mappedNode, sampler });
      }
      if (!channels.length) continue;
      const baseName = animation.getName() || "Animation";
      let name = baseName;
      let suffix = 2;
      while (names.has(name)) name = baseName + "_" + suffix++;
      names.add(name);
      const next = characterDoc.createAnimation(name);
      for (const { channel, mappedNode, sampler } of channels) {
        const nextSampler = characterDoc.createAnimationSampler()
          .setInput(copyAccessor(characterDoc, sampler.getInput()))
          .setOutput(copyAccessor(characterDoc, sampler.getOutput()))
          .setInterpolation(sampler.getInterpolation());
        const nextChannel = characterDoc.createAnimationChannel()
          .setTargetNode(mappedNode)
          .setTargetPath(channel.getTargetPath())
          .setSampler(nextSampler);
        next.addSampler(nextSampler).addChannel(nextChannel);
      }
      mergedCount++;
    }
  }
  if (mergedCount < 70) throw new Error("Expected at least 70 compatible animation clips; got " + mergedCount);
  const binary = await io.writeBinary(characterDoc);
  if (binary.byteLength < 500000) throw new Error("Generated character GLB is unexpectedly small");
  await fs.writeFile(outputFile, binary);
  const check = await io.read(outputFile);
  const clips = check.getRoot().listAnimations().length;
  if (clips < 70) throw new Error("Generated character failed clip verification: " + clips);
  console.log(path.basename(outputFile) + ": " + characterNodes.size + " rig nodes, " + clips + " clips, " + (binary.byteLength / 1048576).toFixed(1) + " MiB");
  console.log(path.basename(outputFile) + " animation clips: " + check.getRoot().listAnimations().map((clip) => clip.getName()).sort().join(" | "));
}
async function main() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "nightfall-character-assets-"));
  const publicDir = path.resolve("public/assets/characters");
  await fs.mkdir(publicDir, { recursive: true });
  try {
    const maleGltf = path.join(temp, "Superhero_Male_FullBody.gltf");
    const femaleGltf = path.join(temp, "Superhero_Female_FullBody.gltf");
    const malePath = BASE + "/Superhero_Male_FullBody.gltf";
    const femalePath = BASE + "/Superhero_Female_FullBody.gltf";
    await download(malePath, maleGltf);
    await download(BASE + "/Superhero_Male_FullBody.bin", path.join(temp, "Superhero_Male_FullBody.bin"));
    await download(femalePath, femaleGltf);
    await download(BASE + "/Superhero_Female_FullBody.bin", path.join(temp, "Superhero_Female_FullBody.bin"));

    const maleJson = JSON.parse(await fs.readFile(maleGltf, "utf8"));
    const femaleJson = JSON.parse(await fs.readFile(femaleGltf, "utf8"));
    const textureNames = new Set([...maleJson.images, ...femaleJson.images].map((image) => image.uri));
    for (const name of textureNames) {
      const normalized = name.replace(/_png(\.[^.]+)$/i, "$1");
      const sourceName = normalized !== name ? normalized : name;
      await download(BASE + "/" + sourceName, path.join(temp, sourceName));
      if (sourceName !== name) await fs.copyFile(path.join(temp, sourceName), path.join(temp, name));
    }
    for (const relative of [UAL1, UAL2]) await download(relative, path.join(temp, path.basename(relative)));
    for (const [relative, label] of LICENSES) {
      const destination = path.join(publicDir, "licenses", label.replaceAll(" ", "-") + ".txt");
      await download(relative, destination);
    }

    const maleOutput = path.join(publicDir, "killer.glb");
    const femaleOutput = path.join(publicDir, "survivor.glb");
    await mergeCharacter(maleGltf, [path.join(temp, path.basename(UAL1)), path.join(temp, path.basename(UAL2))], maleOutput);
    await mergeCharacter(femaleGltf, [path.join(temp, path.basename(UAL1)), path.join(temp, path.basename(UAL2))], femaleOutput);
    const [maleStat, femaleStat] = await Promise.all([fs.stat(maleOutput), fs.stat(femaleOutput)]);
    if (maleStat.size === femaleStat.size && (await fs.readFile(maleOutput)).equals(await fs.readFile(femaleOutput))) {
      throw new Error("Survivor and killer exports unexpectedly contain identical model data");
    }
    console.log("Verified distinct survivor and killer GLBs.");
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
