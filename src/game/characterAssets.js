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
  repair: ["repair", "work", "generator"], heal: ["heal", "healing"],
  rescue: ["rescue", "unhook"], vault: ["vault", "window"], locker: ["locker", "hide"],
  pickup: ["pickup", "pick_up"], hook_action: ["hook_action", "hang"],
  kick: ["kick", "generator_kick"], break: ["break", "pallet_break"],
  search: ["search", "locker_search"], trap: ["trap", "place_trap"]
};

export function loadCharacterAsset(url, parent, role = "survivor") {
  return new Promise((resolve, reject) => {
    loader.load(url, (gltf) => {
      const root = cloneSkinned(gltf.scene);
      const roleTint = new THREE.Color(role === "killer" ? "#777780" : "#c1d6c9");
      root.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = true;
          node.receiveShadow = true;
          if (node.material) {
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            for (const material of materials) {
              if (material.color) material.color.multiply(roleTint);
              if ("roughness" in material) material.roughness = Math.max(0.48, material.roughness ?? 0.7);
            }
          }
        }
      });
      const bounds = new THREE.Box3().setFromObject(root);
      const height = Math.max(0.001, bounds.max.y - bounds.min.y);
      const scale = TARGET_HEIGHT / height;
      root.scale.setScalar(scale);
      root.position.y = -bounds.min.y * scale;
      parent.add(root);

      // Give the killer a distinct silhouette while keeping the shared CC0 humanoid rig.
      // These lightweight gear pieces are attached to the animated root and follow its motion.
      if (role === "killer") {
        const armor = new THREE.MeshStandardMaterial({ color: "#252a30", roughness: 0.92, metalness: 0.12 });
        const trim = new THREE.MeshStandardMaterial({ color: "#6f252b", roughness: 0.82, metalness: 0.04 });
        const gear = new THREE.Group();
        const chest = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.22), armor);
        chest.position.set(0, 1.18, 0.015);
        gear.add(chest);
        for (const side of [-1, 1]) {
          const pad = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), armor);
          pad.scale.set(1.15, 0.72, 1.0);
          pad.position.set(side * 0.34, 1.48, 0);
          gear.add(pad);
        }
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.28, 10), trim);
        collar.position.set(0, 1.63, 0);
        gear.add(collar);
        gear.traverse((node) => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
        root.add(gear);
      }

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
      return resolve({ root, mixer, actions, current: null, lastState: "" });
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
