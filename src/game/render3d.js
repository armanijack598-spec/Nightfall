import * as THREE from "three";
import { TILE, MAP_W, MAP_H, WORLD_W, WORLD_H } from "./config";
import { T_WALL, T_WINDOW, T_CRATE, T_GATE } from "./navigation";
import { loadCharacterAsset, characterAnimationState, updateCharacterAnimation } from "./characterAssets";

const mat = (color, roughness = 0.88, metalness = 0.04) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const materials = {
  floor: mat("#111a29"), wall: mat("#34445e"), wallTop: mat("#536783"),
  crate: mat("#76502e"), window: mat("#3b91ad", 0.36, 0.25),
  gate: mat("#26394a", 0.55, 0.3), survivor: mat("#39c5a2", 0.62),
  killer: mat("#d94b50", 0.55), generator: mat("#9b8845", 0.5, 0.42),
  hook: mat("#8b2634", 0.5, 0.25), locker: mat("#2856a3", 0.62, 0.2),
  pallet: mat("#a66b2d"), green: mat("#55bb77", 0.4),
};

function box(w, h, d, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function actor(material) {
  const group = new THREE.Group();
  const skin = mat("#c9b7a4", 0.9);
  const dark = mat("#111827", 0.9);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(9, 22, 5, 10), material);
  torso.position.y = 27;
  torso.castShadow = true;
  group.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(6.4, 16, 12), skin);
  head.position.set(0, 48, 0);
  head.castShadow = true;
  group.add(head);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(6.8, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), dark);
  hood.position.set(0, 50, 0);
  group.add(hood);
  const face = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.2, 1.8), mat("#e8d8c7"));
  face.position.set(0, 46, -5.6);
  group.add(face);
  const limb = (x, y, length, radius, limbMaterial) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const segment = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 4, 8), limbMaterial);
    segment.position.y = -length * 0.48;
    segment.castShadow = true;
    pivot.add(segment);
    group.add(pivot);
    return pivot;
  };
  const arms = [limb(-10, 34, 18, 3.2, material), limb(10, 34, 18, 3.2, material)];
  const hands = arms.map((arm) => {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(3.5, 10, 8), skin);
    hand.position.y = -17;
    arm.add(hand);
    return hand;
  });
  const legs = [limb(-4.5, 17, 19, 3.8, dark), limb(4.5, 17, 19, 3.8, dark)];
  group.userData.animParts = { arms, legs, torso, head, hands };
  return group;
}

export class Renderer3D {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#070b14");
    this.scene.fog = new THREE.Fog("#070b14", 900, 2500);
    this.camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 6000);
    this.scene.add(this.camera);
    this.camera.position.set(WORLD_W / 2, 90, WORLD_H / 2 + 120);
    this.cameraTarget = new THREE.Vector3(WORLD_W / 2, 36, WORLD_H / 2);
    this.cameraPosition = this.camera.position.clone();
    this.raycaster = new THREE.Raycaster();
    this.camera.up.set(0, 1, 0);
    // Simple first-person forearms keep the Killer's action poses visible from the
    // gameplay camera without relying on a hidden full-body mesh.
    this.viewArms = new THREE.Group();
    this.viewArmPivots = [];
    const sleeveMaterial = mat("#343b4b", 0.82);
    const handMaterial = mat("#b9a995", 0.9);
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.28, -0.22, -0.72);
      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.34, 4, 8), sleeveMaterial);
      forearm.rotation.x = -0.18;
      forearm.position.y = -0.02;
      pivot.add(forearm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), handMaterial);
      hand.position.set(0, 0.13, -0.015);
      pivot.add(hand);
      this.viewArms.add(pivot);
      this.viewArmPivots.push(pivot);
    }
    this.camera.add(this.viewArms);
    this.webgl = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this.webgl.shadowMap.enabled = false;
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(new THREE.HemisphereLight("#b8c8df", "#202638", 2.0));
    const keyLight = new THREE.DirectionalLight("#f0e5cf", 2.2);
    keyLight.position.set(-500, 900, -350);
    this.scene.add(keyLight);
    const fill = new THREE.DirectionalLight("#789ac5", 0.8);
    fill.position.set(450, 420, 600);
    this.scene.add(fill);
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.dynamic = new THREE.Group();
    this.scene.add(this.dynamic);
    this.actors = new Map();
    this.characterAssets = new Map();
    this.animationClock = new THREE.Clock();
    this.trapMeshes = new Map();
    this.sporeBeam = null;
    this._buildWorld();
    this._buildActors();
    this.resizeObserver = null;
  }

  _buildWorld() {
    const game = this.game;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_W, WORLD_H), materials.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(WORLD_W / 2, -1, WORLD_H / 2);
    floor.receiveShadow = true;
    this.world.add(floor);

    const grid = new THREE.GridHelper(Math.max(WORLD_W, WORLD_H), Math.max(MAP_W, MAP_H), "#334155", "#1d293b");
    grid.position.set(WORLD_W / 2, 0.1, WORLD_H / 2);
    grid.material.transparent = true;
    grid.material.opacity = 0.2;
    this.world.add(grid);

    const wallHeight = 96;
    for (let ty = 0; ty < MAP_H; ty++) {
      for (let tx = 0; tx < MAP_W; tx++) {
        const tile = game.map.tileAt(tx, ty);
        const x = tx * TILE + TILE / 2;
        const z = ty * TILE + TILE / 2;
        if (tile === T_WALL) {
          this.world.add(box(TILE, wallHeight, TILE, materials.wall, x, wallHeight / 2, z));
          this.world.add(box(TILE * 0.94, 3, TILE * 0.94, materials.wallTop, x, wallHeight + 1.5, z));
        } else if (tile === T_CRATE) {
          this.world.add(box(TILE * 0.82, 46, TILE * 0.82, materials.crate, x, 23, z));
        } else if (tile === T_WINDOW) {
          const axis = game.map.windowAxisAt(tx, ty);
          if (axis === "v") {
            for (const dx of [-14, 14]) this.world.add(box(4, 70, 5, materials.wallTop, x + dx, 35, z));
            this.world.add(box(TILE, 5, 6, materials.wall, x, 2.5, z));
            this.world.add(box(TILE, 6, 6, materials.wall, x, 68, z));
            this.world.add(box(TILE * 0.68, 24, 2, materials.window, x, 47, z));
          } else {
            for (const dz of [-14, 14]) this.world.add(box(5, 70, 4, materials.wallTop, x, 35, z + dz));
            this.world.add(box(6, 5, TILE, materials.wall, x, 2.5, z));
            this.world.add(box(6, 6, TILE, materials.wall, x, 68, z));
            this.world.add(box(2, 24, TILE * 0.68, materials.window, x, 47, z));
          }
        }
      }
    }

    for (const p of game.pallets) {
      const plank = box(p.dir === "h" ? 30 : 8, p.state === "up" ? 48 : 8, p.dir === "h" ? 8 : 30, materials.pallet, p.x, p.state === "up" ? 25 : 4, p.y);
      plank.rotation.y = p.dir === "h" ? 0 : Math.PI / 2;
      this.dynamic.add(plank);
      p._mesh3d = plank;
    }
    for (const w of game.windows) {
      const frame = box(34, 64, 5, materials.window, w.x, 36, w.y);
      this.world.add(frame);
    }
  }

  _buildActors() {
    const game = this.game;
    const all = [...(game.survivors || []), game.killer].filter(Boolean);
    for (const entity of all) {
      const mesh = actor(entity === game.killer ? materials.killer : materials.survivor);
      this.actors.set(entity.id, mesh);
      this.dynamic.add(mesh);
      const assetUrl = entity === game.killer ? "/assets/characters/killer.glb" : "/assets/characters/survivor.glb";
      loadCharacterAsset(assetUrl, mesh, entity === game.killer ? "killer" : "survivor").then((asset) => {
        this.characterAssets.set(entity.id, asset);
        // Keep the lightweight procedural rig visible until the external GLB is ready.
        for (const child of mesh.children) {
          if (child !== asset.root) child.visible = false;
        }
      }).catch(() => {
        // Missing or invalid assets deliberately leave the procedural fallback active.
      });
    }
    for (const trap of game.traps || []) this._createTrapMesh(trap);
    for (const gen of game.generators || []) {
      const g = new THREE.Group();
      g.add(box(36, 24, 28, materials.generator, 0, 15, 0));
      g.add(box(6, 14, 6, materials.gate, -13, 29, -8));
      g.add(box(6, 14, 6, materials.gate, 13, 29, 8));
      g.position.set(gen.x, 0, gen.y);
      this.dynamic.add(g);
      gen._mesh3d = g;
    }
    for (const hook of game.hooks || []) {
      const g = new THREE.Group();
      g.add(box(8, 82, 8, materials.hook, 0, 41, 0));
      g.add(box(30, 6, 6, materials.hook, 10, 77, 0));
      g.position.set(hook.x, 0, hook.y);
      this.dynamic.add(g);
      hook._mesh3d = g;
    }
    for (const locker of game.lockers || []) {
      const g = new THREE.Group();
      g.add(box(28, 62, 22, materials.locker, 0, 31, 0));
      const doorLeft = new THREE.Group();
      doorLeft.position.set(-14, 31, -11);
      doorLeft.add(box(14, 60, 2, materials.gate, 7, 0, 0));
      const doorRight = new THREE.Group();
      doorRight.position.set(14, 31, -11);
      doorRight.add(box(14, 60, 2, materials.gate, -7, 0, 0));
      g.add(doorLeft, doorRight);
      g.position.set(locker.x, 0, locker.y);
      this.dynamic.add(g);
      locker._mesh3d = g;
      locker._doorPivots = [doorLeft, doorRight];
    }
    for (const gate of game.gates || []) {
      const g = new THREE.Group();
      const leaf = box(8, 66, gate.h * TILE * 0.82, materials.gate, 0, 33, 0);
      g.add(leaf);
      g.position.set(gate.x, 0, gate.y);
      this.dynamic.add(g);
      gate._mesh3d = g;
    }
    for (const station of game.removalBoxes || []) {
      const g = box(22, 24, 22, materials.green, station.x, 12, station.y);
      this.dynamic.add(g);
      station._mesh3d = g;
    }
  }

  resize(width, height) {
    this.webgl.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  render(width, height, focus, mode, gameTime) {
    this.resize(width, height);
    const game = this.game;
    const animationDelta = Math.min(0.05, this.animationClock.getDelta());
    const entity = focus || game.playerSurvivor || game.killer;
    if (!entity) return;

    // Dead by Daylight-style viewpoints: survivors use a trailing third-person
    // camera; the Killer uses a first-person camera at eye height.
    const facing = Number.isFinite(entity.facing) ? entity.facing : 0;
    const cameraYaw = Number.isFinite(game.input?.cameraYaw) ? game.input.cameraYaw : facing;
    const cameraPitch = Number.isFinite(game.input?.cameraPitch) ? game.input.cameraPitch : 0;
    const forward = new THREE.Vector3(Math.cos(cameraYaw), 0, Math.sin(cameraYaw));
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const firstPerson = mode === "killer" && entity === game.killer;
    const target = new THREE.Vector3(
      entity.x + (firstPerson ? forward.x * 10 : forward.x * 34),
      (firstPerson ? 43 : 31) + cameraPitch * 90,
      entity.y + (firstPerson ? forward.z * 10 : forward.z * 34)
    );
    let desiredPosition;
    if (firstPerson) {
      desiredPosition = new THREE.Vector3(entity.x, 43, entity.y).addScaledVector(forward, 5);
    } else {
      desiredPosition = new THREE.Vector3(entity.x, 0, entity.y)
        .addScaledVector(forward, -88)
        .addScaledVector(right, 18);
      desiredPosition.y = 68 + cameraPitch * 90;
      // Keep the shoulder camera from passing through nearby walls.
      const rayDirection = desiredPosition.clone().sub(target);
      const cameraDistance = rayDirection.length();
      rayDirection.normalize();
      this.raycaster.set(target, rayDirection);
      this.raycaster.far = cameraDistance;
      const obstruction = this.raycaster.intersectObjects(this.world.children, true)
        .find((hit) => hit.distance > 2);
      if (obstruction) {
        desiredPosition.copy(target).addScaledVector(rayDirection, Math.max(24, obstruction.distance - 12));
      }
    }

    const positionBlend = firstPerson ? 0.42 : 0.22;
    this.cameraPosition.lerp(desiredPosition, positionBlend);
    this.cameraTarget.lerp(target, firstPerson ? 0.5 : 0.28);
    this.camera.position.copy(this.cameraPosition);
    this.camera.lookAt(this.cameraTarget);
    const killerAttackActive = game.killer?.attack?.phase === "windup" || game.killer?.attack?.phase === "recover" || game.killer?.status === "attacking";
    const killerAttackPulse = killerAttackActive ? Math.sin((gameTime || 0) * 17) : 0;
    this.viewArms.visible = firstPerson;
    this.viewArmPivots[0].rotation.set(killerAttackActive ? -0.9 + killerAttackPulse * 0.5 : 0.05, 0, killerAttackActive ? -0.28 : -0.08);
    this.viewArmPivots[1].rotation.set(killerAttackActive ? -0.25 - killerAttackPulse * 0.72 : 0.12, 0, killerAttackActive ? 0.28 : 0.08);
    this.camera.updateMatrixWorld();

    for (const entity of [...(game.survivors || []), game.killer].filter(Boolean)) {
      const mesh = this.actors.get(entity.id);
      if (!mesh) continue;
      const hooked = entity.status === "hooked";
      const down = entity.status === "downed";
      const carried = entity.status === "carried";
      const carrier = carried ? game.killer : null;
      const visualAction = entity.visualAction;
      let visualProgress = 1;
      if (visualAction) {
        visualProgress = Math.max(0, Math.min(1, ((gameTime || 0) - visualAction.startedAt) / visualAction.duration));
        if (visualAction.type === "locker_enter" || visualAction.type === "locker_exit") {
          const eased = visualProgress * visualProgress * (3 - 2 * visualProgress);
          mesh.position.set(
            visualAction.fromX + (visualAction.toX - visualAction.fromX) * eased,
            hooked ? 22 : 0,
            visualAction.fromY + (visualAction.toY - visualAction.fromY) * eased
          );
        }
        if (visualProgress >= 1) entity.visualAction = null;
      }
      const inLocker = !!entity.inLockerId;
      if (!visualAction || visualProgress >= 1) {
        if (carrier) {
          const angle = carrier.facing || 0;
          mesh.position.set(carrier.x - Math.cos(angle) * 12, 27, carrier.y - Math.sin(angle) * 12);
        } else {
          mesh.position.set(entity.x, hooked ? 22 : 0, entity.y);
        }
      }
      mesh.rotation.y = -(entity.facing || 0) - Math.PI / 2;
      mesh.scale.y = down || carried ? 0.72 : hooked ? 0.9 : 1;
      const externalAsset = this.characterAssets.get(entity.id);
      if (externalAsset) updateCharacterAnimation(externalAsset, characterAnimationState(entity, game), animationDelta);
      const parts = mesh.userData.animParts;
      if (parts) {
        const moving = Math.min(1, Math.hypot(entity.vx || 0, entity.vy || 0) / 100);
        const phase = (gameTime || 0) * (moving > 0.15 ? 11 : 2.2) + entity.id.length;
        const swing = Math.sin(phase) * moving * 0.62;
        const action = entity.action || {};
        const killerAction = entity.kind === "killer" ? action.type : "";
        const repairing = !!entity.repairTargetId;
        const healing = !!(entity.healingTargetId || entity.selfHealing);
        const rescuing = !!entity.rescueTargetId || !!entity.selfUnhookAnimation;
        const reviving = !!(entity.reviveTargetId || entity.recovering);
        const openingGate = !!entity.openingGateId;
        const removing = !!entity.removingImplant;
        const attacking = entity.attack?.phase === "windup" || entity.attack?.phase === "recover" || entity.status === "attacking";
        const attackPulse = attacking ? Math.sin((gameTime || 0) * 17) : 0;
        const killerInteracting = entity.kind === "killer" && ["kick_gen", "break_pallet", "close_hatch", "open_locker", "place_trap", "pick_up", "hook"].includes(killerAction);
        const working = repairing || healing || rescuing || reviving || openingGate || removing || killerInteracting;
        const stunned = entity.status === "stunned";
        parts.legs[0].rotation.x = down || carried ? 0 : swing;
        parts.legs[1].rotation.x = down || carried ? 0 : -swing;
        const armPose = repairing ? -0.92 : healing ? -1.18 : rescuing ? -1.48 : reviving ? -1.25 : openingGate ? -1.05 : removing ? -1.35 : killerAction === "open_locker" ? -1.42 : killerAction === "place_trap" ? -1.55 : killerAction === "pick_up" || killerAction === "hook" ? -1.38 : killerAction === "kick_gen" || killerAction === "break_pallet" ? -1.12 : 0;
        parts.arms[0].rotation.x = hooked ? -2.2 : carried ? -0.25 : attacking ? -1.35 + attackPulse * 0.62 : stunned ? -0.3 : working ? armPose + Math.sin(phase * 1.8) * 0.12 : -swing * 0.72;
        parts.arms[1].rotation.x = hooked ? -2.2 : carried ? 0.35 : attacking ? -0.45 - attackPulse * 0.75 : stunned ? 0.3 : working ? armPose - 0.16 + Math.sin(phase * 1.8 + 1.2) * 0.12 : swing * 0.72;
        parts.arms[0].rotation.z = hooked ? -0.42 : attacking ? -0.38 : working ? -0.18 : 0;
        parts.arms[1].rotation.z = hooked ? 0.42 : attacking ? 0.38 : working ? 0.18 : 0;
        parts.torso.rotation.z = down ? -0.85 : carried ? 0.95 : stunned ? 0.18 : Math.sin(phase * 0.5) * moving * 0.045;
        parts.torso.rotation.x = attacking ? -0.18 : working ? 0.14 : 0;
        parts.head.rotation.y = Math.sin(phase * 0.22) * 0.08;
        parts.head.rotation.x = working ? 0.16 : stunned ? -0.2 : 0;
        if (entity.vault) {
          const vaultPhase = Math.max(0, Math.min(1, entity.vault.t || 0));
          mesh.rotation.x = -Math.sin(vaultPhase * Math.PI) * 0.34;
        } else {
          mesh.rotation.x = down ? -0.85 : stunned ? 0.12 : Math.sin(phase) * moving * 0.025;
        }
      }
      const lockerEntering = visualAction?.type === "locker_enter" && visualProgress < 1;
      mesh.visible = (!inLocker || lockerEntering) && entity.status !== "sacrificed" && entity.status !== "escaped" && !(mode === "killer" && entity === game.killer);
      if (entity.vault) {
        const progress = Math.max(0, Math.min(1, entity.vault.t ?? 0));
        mesh.position.y = 8 + Math.sin(progress * Math.PI) * 22;
      }
    }
    for (const locker of game.lockers || []) {
      if (!locker._doorPivots) continue;
      const killerSearch = game.killer?.action?.type === "open_locker" && game.killer.action.targetId === locker.id;
      const anim = locker.animState;
      const transition = anim && (gameTime || 0) - anim.startedAt < anim.duration;
      const open = killerSearch || transition;
      const phase = transition ? Math.max(0, Math.min(1, ((gameTime || 0) - anim.startedAt) / anim.duration)) : 0;
      const amount = killerSearch ? 1 : transition ? Math.sin(phase * Math.PI) : 0;
      locker._doorPivots[0].rotation.y = amount * 1.18;
      locker._doorPivots[1].rotation.y = -amount * 1.18;
    }
    for (const pallet of game.pallets || []) {
      const mesh = pallet._mesh3d;
      if (!mesh) continue;
      const down = pallet.state === "down";
      mesh.scale.y = down ? 0.22 : 1;
      mesh.position.y = down ? 4 : 25;
    }
    for (const gen of game.generators || []) {
      if (gen._mesh3d) {
        gen._mesh3d.children[0].material = gen.repaired ? materials.green : materials.generator;
        if (gen._mesh3d.children[1]) gen._mesh3d.children[1].rotation.y = Math.sin((gameTime || 0) * 5) * 0.22;
        if (gen._mesh3d.children[2]) gen._mesh3d.children[2].rotation.y = -Math.sin((gameTime || 0) * 5) * 0.22;
      }
    }
    const activeTrapIds = new Set();
    for (const trap of game.traps || []) {
      activeTrapIds.add(trap.id);
      let mesh = this.trapMeshes.get(trap.id);
      if (!mesh) mesh = this._createTrapMesh(trap);
      mesh.position.set(trap.x, 0.5, trap.y);
      const pulse = trap.triggered ? 1 + Math.sin((gameTime || 0) * 18) * 0.12 : 1;
      mesh.scale.setScalar(pulse);
      mesh.visible = !trap.consumed;
    }
    for (const [id, mesh] of this.trapMeshes) {
      if (!activeTrapIds.has(id)) {
        this.dynamic.remove(mesh);
        this.trapMeshes.delete(id);
      }
    }
    if (game.sporeStream) {
      const stream = game.sporeStream;
      const start = new THREE.Vector3(stream.x1, 14, stream.y1);
      const end = new THREE.Vector3(stream.x2, 14, stream.y2);
      const direction = end.clone().sub(start);
      const length = Math.max(1, direction.length());
      if (!this.sporeBeam) {
        this.sporeBeam = new THREE.Mesh(
          new THREE.CylinderGeometry(1, 1, 1, 10, 1, true),
          new THREE.MeshBasicMaterial({ color: "#a3e635", transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })
        );
        this.dynamic.add(this.sporeBeam);
      }
      this.sporeBeam.visible = true;
      this.sporeBeam.position.copy(start).add(end).multiplyScalar(0.5);
      this.sporeBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      this.sporeBeam.scale.set(Math.max(2, stream.width * 0.48), length, Math.max(2, stream.width * 0.48));
      this.sporeBeam.material.opacity = 0.22 + (Math.sin((gameTime || 0) * 20) + 1) * 0.08;
    } else if (this.sporeBeam) {
      this.sporeBeam.visible = false;
    }
    if (!this.particlePool) this._buildParticlePool();
    const particles = game.particles || [];
    for (let i = 0; i < this.particlePool.length; i++) {
      const mesh = this.particlePool[i];
      const particle = particles[i];
      mesh.visible = !!particle;
      if (!particle) continue;
      const life = Math.max(0, particle.life / (particle.maxLife || 0.6));
      mesh.position.set(particle.x, 6 + (1 - life) * 18, particle.y);
      mesh.scale.setScalar(Math.max(0.35, (particle.size || 3) * (0.35 + life * 0.65)));
      mesh.material.opacity = Math.min(1, life * 1.8);
      mesh.material.color.set(particle.color || "#fbbf24");
    }
    this.scene.fog.near = 700;
    this.scene.fog.far = 4200;
    this.webgl.render(this.scene, this.camera);
  }

  _createTrapMesh(trap) {
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(11, 12, 2, 12), materials.hook);
    base.position.y = 1;
    group.add(base);
    const jawMaterial = mat("#b7c0cc", 0.42, 0.72);
    const left = box(2.5, 5, 20, jawMaterial, -7, 4, 0);
    const right = box(2.5, 5, 20, jawMaterial, 7, 4, 0);
    left.rotation.y = 0.12;
    right.rotation.y = -0.12;
    group.add(left, right);
    group.position.set(trap.x, 0.5, trap.y);
    this.dynamic.add(group);
    this.trapMeshes.set(trap.id, group);
    return group;
  }

  _buildParticlePool() {
    this.particlePool = [];
    const geometry = new THREE.SphereGeometry(1, 7, 6);
    for (let i = 0; i < 90; i++) {
      const material = new THREE.MeshBasicMaterial({ color: "#fbbf24", transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      this.dynamic.add(mesh);
      this.particlePool.push(mesh);
    }
  }

  dispose() {
    this.webgl.dispose();
    this.world.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    this.dynamic.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
  }
}
