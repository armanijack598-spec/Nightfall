import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

const loader = new GLTFLoader();
const TARGET_HEIGHT = 52;
const aliases = {
  idle: ["idle", "breath"], walk: ["walk", "jog"], run: ["run", "jog", "sprint"],
  crouch: ["crouch", "sneak"], crawl: ["crawl", "downed"], jump: ["jump", "vault", "climb"],
  death: ["death", "dead", "fall"],
  attack: ["attack", "swing"], stun: ["stun", "stagger"], downed: ["downed", "crawl"],
  carried: ["carried", "carry"], hooked: ["hooked", "hook_idle"],
  repair: ["repair", "fixing", "work", "generator"], heal: ["heal", "healing"],
  rescue: ["rescue", "unhook"], vault: ["vault", "window"], locker: ["locker", "hide"],
  pickup: ["pickup", "pick_up"], hook_action: ["hook_action", "hang"],
  kick: ["kick", "generator_kick"], break: ["break", "pallet_break"],
  search: ["search", "locker_search"], trap: ["trap", "place_trap"]
};


function normalizedBoneName(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findBone(root, terms) {
  const bones = [];
  root.traverse((node) => { if (node.isBone) bones.push(node); });
  // Prefer exact names before partial matches so spine_01 is not mistaken for
  // spine_03 merely because both contain the word "spine".
  for (const term of terms) {
    const exact = bones.find((node) => normalizedBoneName(node.name) === term);
    if (exact) return exact;
  }
  for (const term of terms) {
    const partial = bones.find((node) => {
      const name = normalizedBoneName(node.name);
      return name.endsWith(term) || name.includes(term);
    });
    if (partial) return partial;
  }
  return null;
}

function wardrobeMesh(geometry, material, position, rotation = null) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Original, lightweight clothing overlays are attached to animated bones so
// jackets, straps, pads and boots follow the existing animation rig.
function addOriginalWardrobe(root, role, modelScale, variant = "") {
  const killer = role === "killer";
  const palettes = killer ? {
    stalker: ["#24232a", "#493039", "#9a5550"],
    trapper: ["#37302a", "#5b4933", "#c18b45"],
    infector: ["#263a2b", "#314c30", "#a4c76a"]
  } : {
    mara: ["#344b50", "#26343b", "#d1a36a"],
    vex: ["#50333a", "#2b252d", "#d78b78"],
    iris: ["#35483a", "#222f2a", "#a9ad75"],
    sable: ["#3f3551", "#252437", "#aa8dc6"]
  };
  const paletteKey = normalizedBoneName(variant);
  const palette = palettes[paletteKey] || (killer ? ["#24232a", "#493039", "#9a5550"] : ["#35484a", "#26343a", "#bd9560"]);
  const [fabricColor, secondaryColor, trimColor] = palette;
  const fabric = new THREE.MeshStandardMaterial({ color: fabricColor, roughness: 0.94, metalness: 0.02 });
  const secondary = new THREE.MeshStandardMaterial({ color: secondaryColor, roughness: 0.88, metalness: 0.06 });
  const trim = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.72, metalness: 0.18 });
  const rubber = new THREE.MeshStandardMaterial({
    color: "#171a20",
    roughness: 0.98,
    metalness: 0.01
  });
  const unit = 1 / Math.max(0.001, modelScale);
  const scaled = (value) => value * unit;
  const attached = [];

  const hips = findBone(root, ["mixamorighips", "hips", "pelvis"]);
  const spine = findBone(root, ["spine01", "mixamorigspine", "spine"]);
  const leftArm = findBone(root, ["upperarml", "mixamorigleftarm", "leftupperarm", "leftarm"]);
  const rightArm = findBone(root, ["upperarmr", "mixamorigrightarm", "rightupperarm", "rightarm"]);
  const leftForearm = findBone(root, ["lowerarml", "mixamorigleftforearm", "leftlowerarm", "leftforearm"]);
  const rightForearm = findBone(root, ["lowerarmr", "mixamorigrightforearm", "rightlowerarm", "rightforearm"]);
  const leftLeg = findBone(root, ["thighl", "mixamorigleftupleg", "leftthigh", "leftupleg"]);
  const rightLeg = findBone(root, ["thighr", "mixamorigrightupleg", "rightthigh", "rightupleg"]);
  const leftFoot = findBone(root, ["footl", "mixamorigleftfoot", "leftfoot"]);
  const rightFoot = findBone(root, ["footr", "mixamorigrightfoot", "rightfoot"]);

  if (spine) {
    const jacket = wardrobeMesh(
      new THREE.CylinderGeometry(scaled(killer ? 8.5 : 7.8), scaled(killer ? 9.8 : 8.8), scaled(killer ? 25 : 21), 10, 1, false),
      fabric, [0, scaled(7), 0]
    );
    spine.add(jacket); attached.push(jacket);

    // Survivor field pack / Killer back-mounted coat reinforcement.
    const backPack = wardrobeMesh(
      new THREE.BoxGeometry(scaled(killer ? 12 : 10), scaled(killer ? 15 : 13), scaled(5)),
      secondary, [0, scaled(6), scaled(8)]
    );
    spine.add(backPack); attached.push(backPack);
    for (const side of [-1, 1]) {
      const packStrap = wardrobeMesh(
        new THREE.BoxGeometry(scaled(2), scaled(16), scaled(1.4)),
        trim, [scaled(side * 4.2), scaled(7), scaled(5.8)]
      );
      spine.add(packStrap); attached.push(packStrap);
    }

    const frontPanel = wardrobeMesh(
      new THREE.BoxGeometry(scaled(8.5), scaled(15), scaled(1.1)),
      secondary, [0, scaled(7), scaled(-7.1)]
    );
    spine.add(frontPanel); attached.push(frontPanel);

    const trimLine = wardrobeMesh(
      new THREE.BoxGeometry(scaled(1.1), scaled(17), scaled(1.35)),
      trim, [0, scaled(7), scaled(-7.9)]
    );
    spine.add(trimLine); attached.push(trimLine);

    if (killer) {
      const collar = wardrobeMesh(
        new THREE.BoxGeometry(scaled(17), scaled(5), scaled(5)),
        secondary, [0, scaled(17), scaled(-1)]
      );
      spine.add(collar); attached.push(collar);
      for (const side of [-1, 1]) {
        const strap = wardrobeMesh(
          new THREE.BoxGeometry(scaled(2.1), scaled(18), scaled(1.4)),
          trim, [scaled(side * 5.3), scaled(7), scaled(-7.8)],
          [0, 0, side * -0.12]
        );
        spine.add(strap); attached.push(strap);
      }
    } else {
      const pocket = wardrobeMesh(
        new THREE.BoxGeometry(scaled(5.5), scaled(5), scaled(2.2)),
        secondary, [scaled(-4.6), scaled(4), scaled(-8)]
      );
      spine.add(pocket); attached.push(pocket);
    }
  }

  if (hips) {
    const belt = wardrobeMesh(
      new THREE.TorusGeometry(scaled(8.7), scaled(1.05), 6, 18),
      trim, [0, 0, 0], [Math.PI / 2, 0, 0]
    );
    hips.add(belt); attached.push(belt);
    for (const side of [-1, 1]) {
      const pouch = wardrobeMesh(
        new THREE.BoxGeometry(scaled(4.2), scaled(5.2), scaled(3.2)),
        secondary, [scaled(side * 7), scaled(-1.8), scaled(-1)]
      );
      hips.add(pouch); attached.push(pouch);
    }
  }

  for (const [bone, side] of [[leftArm, -1], [rightArm, 1]]) {
    if (!bone) continue;
    const pad = wardrobeMesh(
      new THREE.SphereGeometry(scaled(killer ? 5.3 : 4.2), 10, 8),
      secondary, [0, scaled(-1), 0]
    );
    pad.scale.set(1.05, 0.7, 1.05);
    bone.add(pad); attached.push(pad);
    if (killer) {
      const plate = wardrobeMesh(
        new THREE.BoxGeometry(scaled(5.8), scaled(2.2), scaled(5.8)),
        trim, [0, scaled(-2), scaled(-1)]
      );
      bone.add(plate); attached.push(plate);
    }
  }

  for (const bone of [leftForearm, rightForearm]) {
    if (!bone) continue;
    const cuff = wardrobeMesh(
      new THREE.CylinderGeometry(scaled(3.8), scaled(3.8), scaled(3.4), 8),
      secondary, [0, scaled(-2), 0]
    );
    bone.add(cuff); attached.push(cuff);
  }

  for (const bone of [leftLeg, rightLeg]) {
    if (!bone) continue;
    const knee = wardrobeMesh(
      new THREE.BoxGeometry(scaled(7.2), scaled(5.5), scaled(3.2)),
      killer ? secondary : trim, [0, scaled(-8), scaled(-1)]
    );
    bone.add(knee); attached.push(knee);
  }

  for (const bone of [leftFoot, rightFoot]) {
    if (!bone) continue;
    const boot = wardrobeMesh(
      new THREE.BoxGeometry(scaled(6.5), scaled(4.5), scaled(10)),
      rubber, [0, scaled(-1.5), scaled(-2.5)]
    );
    bone.add(boot); attached.push(boot);
    const sole = wardrobeMesh(
      new THREE.BoxGeometry(scaled(6.8), scaled(1.1), scaled(10.2)),
      trim, [0, scaled(-3.8), scaled(-2.5)]
    );
    bone.add(sole); attached.push(sole);
  }

  // If a source rig uses unfamiliar bone names, avoid placing detached props
  // in world space. The stock model remains fully usable without the overlays.
  return {
    count: attached.length,
    anchors: { hips: hips?.name || null, spine: spine?.name || null, leftArm: leftArm?.name || null, rightArm: rightArm?.name || null, leftForearm: leftForearm?.name || null, rightForearm: rightForearm?.name || null, leftLeg: leftLeg?.name || null, rightLeg: rightLeg?.name || null, leftFoot: leftFoot?.name || null, rightFoot: rightFoot?.name || null },
    materials: [fabric, secondary, trim, rubber]
  };
}

export function loadCharacterAsset(url, parent, role = "survivor", variant = "") {
  return new Promise((resolve, reject) => {
    loader.load(url, (gltf) => {
      const root = cloneSkinned(gltf.scene);
      root.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = true;
          node.receiveShadow = true;
          if (node.material) {
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            for (const material of materials) {
              // Preserve the source albedo and PBR maps. The previous role tint
              // multiplied every material color and washed out skin, clothing,
              // and fabric textures before the model reached the renderer.
              if ("roughness" in material) material.roughness = Math.max(0.52, material.roughness ?? 0.72);
              if ("metalness" in material) material.metalness = Math.min(0.82, material.metalness ?? 0.05);
            }
          }
        }
      });
      const bounds = new THREE.Box3().setFromObject(root);
      const height = Math.max(0.001, bounds.max.y - bounds.min.y);
      const scale = TARGET_HEIGHT / height;
      root.scale.setScalar(scale);
      root.position.y = -bounds.min.y * scale;
      const wardrobe = addOriginalWardrobe(root, role, scale, variant);
      parent.add(root);

      const mixer = new THREE.AnimationMixer(root);
      const actions = new Map();
      for (const [state, words] of Object.entries(aliases)) {
        const clip = gltf.animations.find((candidate) => {
          const name = candidate.name.toLowerCase().replace(/[\s-]+/g, "_");
          return words.some((word) => name.includes(word));
        });
        if (clip) {
          const action = mixer.clipAction(clip);
          action.enabled = true;
          actions.set(state, action);
        }
      }
      return resolve({ root, mixer, actions, current: null, lastState: "", wardrobe });
    }, undefined, reject);
  });
}

export function characterAnimationState(entity, game) {
  const status = entity.status || "idle";
  if (status === "hooked") return "hooked";
  if (status === "downed") return "downed";
  if (status === "sacrificed" || status === "dead") return "death";
  if (status === "carried") return "carried";
  if (status === "stunned") return "stun";
  if (entity.vault) return "vault";
  if (entity.attack?.phase === "windup" || entity.attack?.phase === "recover" || status === "attacking") return "attack";

  const action = entity.action?.type || "";
  if (entity.kind === "killer") {
    if (action === "open_locker") return "search";
    if (action === "place_trap") return "trap";
    if (action === "pick_up") return "pickup";
    if (action === "hook") return "hook_action";
    if (action === "kick_gen") return "kick";
    if (action === "break_pallet") return "break";
  }
  if (entity.inLockerId || entity.visualAction?.type?.startsWith("locker_")) return "locker";
  if (entity.crouching || entity.isCrouching) return "crouch";
  if (entity.crawling || status === "crawling") return "crawl";
  if (entity.repairTargetId) return "repair";
  if (entity.healingTargetId || entity.selfHealing) return "heal";
  if (entity.rescueTargetId || entity.selfUnhookAnimation) return "rescue";
  const moving = Math.hypot(entity.vx || 0, entity.vy || 0);
  if (moving > 115) return "run";
  if (moving > 12) return "walk";
  return "idle";
}

export function updateCharacterAnimation(asset, state, delta) {
  if (!asset) return;
  const next = asset.actions.has(state) ? state : asset.actions.has("idle") ? "idle" : "";
  if (next && next !== asset.lastState) {
    const previous = asset.current;
    const current = asset.actions.get(next);
    const oneShot = ["attack", "stun", "vault", "jump", "death", "pickup", "hook_action", "kick", "break", "search", "trap"].includes(next);
    current.reset();
    current.setLoop(oneShot ? THREE.LoopOnce : THREE.LoopRepeat, oneShot ? 1 : Infinity);
    current.clampWhenFinished = oneShot;
    current.fadeIn(0.16).play();
    if (previous && previous !== current) previous.fadeOut(0.14);
    asset.current = current;
    asset.lastState = next;
  }
  asset.mixer.update(Math.min(0.05, Math.max(0, delta)));
}
