import * as THREE from "three";
import { TILE, MAP_W, MAP_H, WORLD_W, WORLD_H } from "./config";
import { T_WALL, T_WINDOW, T_CRATE, T_GATE } from "./navigation";
import { loadCharacterAsset, characterAnimationState, updateCharacterAnimation } from "./characterAssets";

const mat = (color, roughness = 0.88, metalness = 0.04, map = null, bumpScale = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, map, bumpMap: map, bumpScale });

function proceduralTexture(kind, base, seed = 1) {
  // The match-audit runner imports the renderer in Node without a DOM.
  // Keep server-side simulations headless; browsers build the full textures.
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  let state = seed >>> 0;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  if (kind === "concrete") {
    for (let i = 0; i < 1700; i++) {
      const shade = Math.floor(70 + random() * 85);
      ctx.fillStyle = `rgba(${shade},${shade + 5},${shade + 12},${0.025 + random() * 0.12})`;
      const x = random() * 256, y = random() * 256;
      ctx.fillRect(x, y, 1 + random() * 5, 1 + random() * 4);
    }
    for (let i = 0; i < 10; i++) {
      const x = random() * 256;
      ctx.fillStyle = "rgba(8,14,24,0.12)";
      ctx.fillRect(x, 0, 2 + random() * 5, 256);
    }
    ctx.strokeStyle = "rgba(9,15,24,0.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, 240, 240);
    ctx.strokeStyle = "rgba(180,194,207,0.10)";
    ctx.lineWidth = 1;
    for (let y = 48; y < 256; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    }
  } else if (kind === "painted-metal") {
    for (let i = 0; i < 650; i++) {
      const alpha = 0.04 + random() * 0.2;
      ctx.strokeStyle = random() > 0.5 ? `rgba(225,230,233,${alpha})` : `rgba(8,12,18,${alpha})`;
      ctx.lineWidth = 0.4 + random() * 1.5;
      const x = random() * 256, y = random() * 256;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + random() * 32, y + random() * 3); ctx.stroke();
    }
    ctx.fillStyle = "rgba(12,18,26,0.35)";
    for (let y = 0; y < 256; y += 32) ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = "rgba(230,190,75,0.48)";
    for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 3, 256);
  } else if (kind === "rubber") {
    for (let y = 0; y < 256; y += 8) {
      ctx.fillStyle = y % 16 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.035)";
      ctx.fillRect(0, y, 256, 3);
    }
    for (let i = 0; i < 450; i++) {
      ctx.fillStyle = `rgba(0,0,0,${random() * 0.13})`;
      ctx.fillRect(random() * 256, random() * 256, 2 + random() * 12, 1 + random() * 3);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

const concreteMap = proceduralTexture("concrete", "#35404b", 17);
const steelMap = proceduralTexture("painted-metal", "#303b48", 29);
const rubberMap = proceduralTexture("rubber", "#171d25", 41);
const materials = {
  floor: mat("#111a29"), wall: mat("#a4aab0", 0.96, 0.02, concreteMap, 0.34),
  wallTop: mat("#7c858e", 0.92, 0.04, concreteMap, 0.28),
  crate: mat("#76502e"), window: mat("#3b91ad", 0.36, 0.25),
  gate: mat("#26394a", 0.55, 0.3), survivor: mat("#39c5a2", 0.62),
  killer: mat("#d94b50", 0.55), generator: mat("#b28b3d", 0.48, 0.58, steelMap, 0.18),
  generatorDark: mat("#171d24", 0.78, 0.34, rubberMap, 0.12),
  generatorMetal: mat("#87929a", 0.38, 0.78),
  warning: mat("#e4b94f", 0.62, 0.18),
  hook: mat("#8b2634", 0.5, 0.25),
  locker: mat("#9aa2aa", 0.58, 0.52, steelMap, 0.16),
  lockerDark: mat("#252e39", 0.76, 0.22, rubberMap, 0.1),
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
      const assetBase = `${import.meta.env.BASE_URL}assets/characters/`;
      const assetUrl = entity === game.killer ? `${assetBase}killer.glb` : `${assetBase}survivor.glb`;
      const role = entity === game.killer ? "killer" : "survivor";
      const wardrobeVariant = entity === game.killer
        ? (game.killerType || game.killerDef?.id || "stalker")
        : (entity.archetype?.name || entity.name || "survivor");
      loadCharacterAsset(assetUrl, mesh, role, wardrobeVariant).then((asset) => {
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
      // Industrial repair machine: reinforced skid, engine block, alternator,
      // belt housing, exhaust, fuel canister, gauges and readable service panels.
      g.add(box(38, 25, 30, materials.generator, 0, 16, 0));
      g.add(box(6, 14, 6, materials.gate, -13, 29, -8));
      g.add(box(6, 14, 6, materials.gate, 13, 29, 8));
      g.add(box(42, 4, 34, materials.generatorDark, 0, 2, 0));
      g.add(box(24, 3, 24, materials.generatorMetal, 0, 29, 0));
      g.add(box(16, 12, 12, materials.generatorDark, 0, 36, -2));
      g.add(box(12, 9, 5, materials.generatorMetal, 0, 38, -10));
      g.add(box(9, 8, 3, materials.warning, 0, 39, -13));
      const flywheel = new THREE.Mesh(new THREE.TorusGeometry(8, 2, 8, 18), materials.generatorMetal);
      flywheel.position.set(-20, 18, 0);
      flywheel.rotation.y = Math.PI / 2;
      g.add(flywheel);
      gen._flywheel3d = flywheel;
      g.add(box(3, 20, 3, materials.generatorDark, -20, 18, 0));
      g.add(box(5, 13, 5, materials.generatorMetal, 19, 31, -7));
      g.add(box(3, 18, 3, materials.generatorDark, 19, 43, -7));
      g.add(box(11, 4, 8, materials.generatorDark, 17, 20, 11));
      g.add(box(8, 13, 7, materials.warning, -12, 31, 13));
      g.add(box(5, 4, 3, materials.generatorMetal, -12, 39, 17));
      for (const x of [-12, 0, 12]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1, 8), materials.generatorMetal);
        bolt.rotation.x = Math.PI / 2; bolt.position.set(x, 28, 15.5); g.add(bolt);
      }
      const gauge = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 2, 16), materials.generatorDark);
      gauge.rotation.x = Math.PI / 2; gauge.position.set(9, 34, -16); g.add(gauge);
      const gaugeFace = new THREE.Mesh(new THREE.CircleGeometry(2.6, 16), materials.warning);
      gaugeFace.position.set(9, 34, -17.2); g.add(gaugeFace);
      for (let i = 0; i < 3; i++) {
        const cable = new THREE.Mesh(new THREE.TorusGeometry(5 + i * 1.4, 0.7, 5, 16, Math.PI), materials.generatorDark);
        cable.rotation.set(Math.PI / 2, 0, Math.PI + i * 0.15);
        cable.position.set(0, 27 + i * 2, 11); g.add(cable);
      }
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
      // Tall, weathered steel hiding cabinet with a recessed frame and split doors.
      g.add(box(30, 64, 24, materials.lockerDark, 0, 32, 0));
      g.add(box(26, 59, 19, materials.locker, 0, 32, 1));
      g.add(box(32, 4, 27, materials.generatorDark, 0, 64, 0));
      g.add(box(32, 4, 27, materials.generatorDark, 0, 2, 0));
      g.add(box(3, 58, 3, materials.generatorMetal, -14, 32, -11));
      g.add(box(3, 58, 3, materials.generatorMetal, 14, 32, -11));
      const doorLeft = new THREE.Group();
      doorLeft.position.set(-14, 31, -12);
      doorLeft.add(box(14, 59, 2.4, materials.locker, 7, 0, 0));
      doorLeft.add(box(10, 53, 0.8, materials.lockerDark, 7, 0, -1.5));
      doorLeft.add(box(2, 8, 2, materials.generatorMetal, 11, -1, -2.2));
      doorLeft.add(box(1.5, 5, 1.5, materials.warning, 11, -1, -3.4));
      for (const y of [-23, 23]) {
        const hinge = box(2.5, 7, 3, materials.generatorMetal, 0, y, 0);
        doorLeft.add(hinge);
      }
      const doorRight = new THREE.Group();
      doorRight.position.set(14, 31, -12);
      doorRight.add(box(14, 59, 2.4, materials.locker, -7, 0, 0));
      doorRight.add(box(10, 53, 0.8, materials.lockerDark, -7, 0, -1.5));
      doorRight.add(box(2, 8, 2, materials.generatorMetal, -11, -1, -2.2));
      doorRight.add(box(1.5, 5, 1.5, materials.warning, -11, -1, -3.4));
      for (const y of [-23, 23]) {
        const hinge = box(2.5, 7, 3, materials.generatorMetal, 0, y, 0);
        doorRight.add(hinge);
      }
      g.add(doorLeft, doorRight);
      // Vent slots and a worn identification plate on the upper front.
      for (let i = 0; i < 5; i++) {
        g.add(box(3, 1.2, 1, materials.generatorDark, -7 + i * 3.5, 53, -12.2));
      }
      g.add(box(10, 5, 1.2, materials.warning, 0, 43, -12.4));
      g.add(box(8, 3, 0.8, materials.generatorDark, 0, 43, -13.2));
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
        const machinePhase = (gameTime || 0) * (gen.repaired ? 8 : 3.2);
        if (gen._mesh3d.children[1]) gen._mesh3d.children[1].rotation.y = Math.sin(machinePhase) * 0.22;
        if (gen._mesh3d.children[2]) gen._mesh3d.children[2].rotation.y = -Math.sin(machinePhase) * 0.22;
        if (gen._flywheel3d) gen._flywheel3d.rotation.z += animationDelta * (gen.repaired ? 5.5 : 2.1);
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
