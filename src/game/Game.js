// NIGHTFALL: THE LAST CIRCUIT — game manager
import {
  MAP_DEF,
  MAP_W,
  MAP_H,
  TILE,
  WORLD_W,
  WORLD_H,
  SURVIVOR_BASE,
  KILLERS,
  SURVIVOR_ARCHETYPES,
  PLAYER_SURVIVOR_COLOR,
  PLAYER_KILLER_COLOR,
} from "./config";
import { buildMap, resolveCollision, tileCenter, hasLOS, pathClear, randomFloorNear } from "./navigation";
import {
  createSurvivor,
  createKiller,
  createGenerator,
  createHook,
  createPallet,
  createWindow,
  createLocker,
  createGate,
  createTrap,
} from "./entities";
import { computeModifiers, emptyModifiers, SURVIVOR_PERKS, KILLER_PERKS, ALL_PERKS, ADDON_CATALOGUE, KILLER_ADDONS, SURVIVOR_ITEMS } from "./perks";
import * as I from "./interactions";
import { ORIGINAL_HEX_IDS, originalEvent, originalFactor, originalFlag, originalRegression, originalSurvivorHaste, originalPerkHUD } from "./originalPerks.js";
import { updateSurvivorAI } from "./ai/survivorAI";
import { updateKillerAI, initKillerAI } from "./ai/killerAI";
import { Renderer } from "./render";
import { createArenaLayout } from "./authoredMaps";
import { shufflePPOGeneratorOrder } from "./ai/ppoPolicy";

const FIXED_STEP = 1 / 60;
const PICKUP_RANGE = 48;
const STATUS_EFFECT_SIDES = {
  haste: ["survivor", "killer"],
  exhausted: ["survivor"],
  oblivious: ["survivor"],
  hindered: ["survivor", "killer"],
  exposed: ["survivor"],
  broken: ["survivor"],
  mangled: ["survivor"],
  hemorrhage: ["survivor"],
};

export class Game {
  constructor({ canvas, config, input, audio, settings, onSnapshot, onEnd, layout }) {
    this.config = config;
    this.mode = config.mode || "survivor";
    this.killerType = config.killerType || "stalker";
    this.killerDef = KILLERS[this.killerType] || KILLERS.stalker;
    this.layout = layout || this._randomizeLayout();
    this.map = buildMap(this.layout);
    this.worldW = WORLD_W;
    this.worldH = WORLD_H;
    this.input = input;
    this.audio = audio;
    this.settings = settings || { sound: true, debug: false };
    this.onSnapshot = onSnapshot;
    this.onEnd = onEnd;

    this.emptyMods = emptyModifiers();

    // Automated matches must exercise real loadouts on the AI-controlled player slot.
    // Preserve explicitly supplied builds; only fill empty simulation loadouts.
    if (config.simulationAI) {
      const pickIds = (items, count) => [...items].sort(() => Math.random() - 0.5).slice(0, count).map((item) => item.id);
      if (this.mode === "survivor") {
        if (!(config.perks || []).length) config.perks = pickIds(SURVIVOR_PERKS, 4);
        // The recorded simulation survivor must exercise the defensive timing perk.
        if (!config.perks.includes("dead_hard")) config.perks = ["dead_hard", ...config.perks.filter((id) => id !== "dead_hard").slice(0, 3)];
        if (!(config.addons || []).length) config.addons = pickIds(ADDON_CATALOGUE.filter((addon) => addon.implemented), 2);
      } else {
        if (!(config.perks || []).length) config.perks = pickIds(KILLER_PERKS, 4);
        const validKillerAddons = KILLER_ADDONS.filter((addon) => addon.killer === this.killerType);
        if (!(config.killerAddons || []).length) config.killerAddons = pickIds(validKillerAddons, 2);
      }
    }
    this.playerMods = computeModifiers(config.perks || [], config.addons || []);

    this.time = 0;
    this.ended = false;
    this.paused = false;
    this.result = null;
    this.running = false;
    this.raf = null;
    this.last = 0;
    this.acc = 0;

    this.gensDone = 0;
    this.powerOn = false;
    this.clues = [];
    this.noiseEvents = [];
    this.trails = [];
    this.trapAlert = null;
    this.sharedKiller = null;
    this.messages = [];
    this.playerFeedback = null;
    this.particles = [];
    this.sporeProjectiles = [];
    this.sporeStream = null;
    this.endgameCollapse = null;
    this.alerts = [];
    this.playerContext = null;
    this.debug = { fps: 60, frameMs: 16.7, updateMs: 0, renderMs: 0, snapshotMs: 0, callbackMs: 0, longTaskMs: 0, longTaskCount: 0, longTaskRecentCount: 0, longTaskRecentMax: 0, aiMs: 0, aiMax: 0, entities: 0 };
    this.longTaskObserver = null;
    this._opts = null;
    this.snapshotTimer = 0;
    // Keep React HUD updates lighter on phones; the canvas simulation still renders every RAF.
    this.snapshotInterval = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "") ? 0.2 : 0.1;
    this.longTaskEntries = [];
    // AI decisions run at 30 Hz; movement, collisions and rendering remain on the 60 Hz loop.
    this.aiAccumulator = 0;
    this.cheats = { godMode: false, speedBoost: false, superSpeed: false, oneHitDown: false, instantActions: false, instantGens: false, fastGens: false, noSkillChecks: false, revealAll: false, revealSurvivors: false, noCooldowns: false, noHookTimer: false, longReach: false };
    this.recorderEnabled = config.recorderTesting === true;
    this.recorderTuning = { pace: 1, generator: 1, gate: 1, hatch: 1, recharge: 1, cooldown: 1, perk: 1 };
    this.recorderInvincibilityActive = false;
    this.recorderInvincibilityStatus = "healthy";

    this._setupEntities();

    this.renderer = canvas ? new Renderer(canvas, this) : null;
    if (this.input && this.input.attach) this.input.attach();
    this.frame = this.frame.bind(this);
  }

  _randomizeLayout() {
    return createArenaLayout(this.config.mapId || null, this.config.mapSeed ?? null);
  }

  _setupEntities() {
    this.generators = this.layout.generators.map((p, i) => createGenerator(tileCenter(p.x, p.y), i));
    this.rlGeneratorOrder = this.config.ppoOpponent ? shufflePPOGeneratorOrder(this.generators) : this.generators.slice();
    if (this.mode === "survivor" && this.playerMods.firstGenBonus > 0 && this.generators[0]) this.generators[0].progress = this.playerMods.firstGenBonus;
    this.hooks = this.layout.hooks.map((p, i) => createHook(tileCenter(p.x, p.y), i));
    this.totems = this.hooks.slice(0, 5).map((hook, i) => {
      const tileX = Math.floor(hook.x / TILE), tileY = Math.floor(hook.y / TILE);
      const pos = randomFloorNear(this.map, tileX, tileY, 4);
      return { kind: "totem", id: "t" + i, x: pos.x, y: pos.y, cleansed: false, hex: false, hexType: null, cleanseProgress: 0 };
    });
    this.pallets = this.layout.pallets.map((p, i) => createPallet(p, i));
    this.windows = this.layout.windows.map((p, i) => createWindow(p, i));
    this.lockers = this.layout.lockers.map((p, i) => createLocker(p, i));
    this.gates = this.layout.gates.map((p, i) => createGate(p, i));
    this.traps = [];
    this.removalBoxes = this.killerType === "infector" ? (this.layout.removalStations || []).slice(0, 4).filter((p) => this.map.tileAt(p.x, p.y) === 0).map((p, i) => {
      const c = tileCenter(p.x, p.y);
      return { id: `rb${i}`, x: c.x, y: c.y, stationIndex: i, corrupted: false };
    }) : [];
    this.hatch = null;
    this.hatchSpawned = false;

    const spawns = this.layout.survivorSpawns.map((p) => tileCenter(p.x, p.y));
    const aiArchetypes =
      this.mode === "survivor"
        ? [SURVIVOR_ARCHETYPES[0], SURVIVOR_ARCHETYPES[2], SURVIVOR_ARCHETYPES[3]]
        : SURVIVOR_ARCHETYPES;
    this.survivors = [];
    this.playerSurvivor = null;
    let aiIdx = 0;
    for (let i = 0; i < 4; i++) {
      const sp = spawns[i] || spawns[0];
      if (this.mode === "survivor" && i === 0) {
        const s = createSurvivor({
          name: "You",
          color: PLAYER_SURVIVOR_COLOR,
          isPlayer: true,
          x: sp.x,
          y: sp.y,
        });
        this.playerSurvivor = s;
        s.itemId = SURVIVOR_ITEMS.some((item) => item.id === this.config.itemId) ? this.config.itemId : null;
        s.itemCharges = s.itemId ? SURVIVOR_ITEMS.find((item) => item.id === s.itemId).charges : 0;
        if ((this.config.perks || []).includes("no_mither")) s.status = "injured";
        this.survivors.push(s);
      } else {
        const arch = aiArchetypes[aiIdx++ % aiArchetypes.length];
        const s = createSurvivor({
          name: arch.name,
          archetype: arch,
          color: arch.color,
          x: sp.x,
          y: sp.y,
        });
        const metaBuilds = [
          { type: "chase", perks: ["sprint_burst", "lithe", "overcome", "fixated"] },
          { type: "loop", perks: ["windows_opp", "lithe", "fixated", "resilience"] },
          { type: "heal", perks: ["field_medic", "botany_knowledge", "wells_make_it", "borrowed_time"] },
          { type: "repair", perks: ["technician", "hyperfocus", "streetwise", "resilience"] },
          { type: "rescue", perks: ["deliverance", "borrowed_time", "wells_make_it", "kindred"] },
        ];
        const metaBuild = Math.random() < 0.09 ? metaBuilds[Math.floor(Math.random() * metaBuilds.length)] : null;
        s.itemId = Math.random() < 0.5 ? "medkit" : "toolbox";
        s.itemCharges = SURVIVOR_ITEMS.find((item) => item.id === s.itemId).charges;
        const shuffled = [...SURVIVOR_PERKS].sort(() => Math.random() - 0.5);
        s.metaBuildType = metaBuild?.type || null;
        s.perkIds = metaBuild ? metaBuild.perks.filter((id) => SURVIVOR_PERKS.some((perk) => perk.id === id)) : shuffled.slice(0, 4).map((perk) => perk.id);

        // AI Survivors bring two random, gameplay-supported add-ons into every Trial.
        const usableAddons = ADDON_CATALOGUE.filter((addon) => addon.implemented);
        s.addonIds = usableAddons
          .sort(() => Math.random() - 0.5)
          .slice(0, 2)
          .map((addon) => addon.id);
        s.mods = computeModifiers(s.perkIds, s.addonIds);
        if (s.mods.noMither) s.status = "injured";
        this.survivors.push(s);
      }
    }

    this.obsessionId = this.survivors[Math.floor(Math.random() * this.survivors.length)]?.id || null;

    // CI-only full-match simulation: let the player slot be driven by the same
    // utility AI as the bots, so neither side is an idle human placeholder.
    if (this.config.simulationAI && this.playerSurvivor) {
      this.playerSurvivor.archetype = SURVIVOR_ARCHETYPES[1];
      this.playerSurvivor.metaBuildType = "loop";
      this.playerSurvivor.perkIds = [...(this.config.perks || [])];
      this.playerSurvivor.addonIds = [...(this.config.addons || [])];
      this.playerSurvivor.mods = this.playerMods;
    }

    const ks = this.layout.killerSpawns[this.killerType] || { x: 20, y: 14 };
    const ksp = tileCenter(ks.x, ks.y);
    const killerPerkIds = this.mode === "killer"
      ? [...(this.config.perks || [])]
      : [...KILLER_PERKS].sort(() => Math.random() - 0.5).slice(0, 4).map((perk) => perk.id);
    const killerAddonIds = this.mode === "killer"
      ? (this.config.killerAddons || []).filter((id) => KILLER_ADDONS.some((addon) => addon.id === id && addon.killer === this.killerType))
      : KILLER_ADDONS.filter((addon) => addon.killer === this.killerType).sort(() => Math.random() - 0.5).slice(0, 2).map((addon) => addon.id);
    this.killer = createKiller(
      this.killerDef,
      ksp,
      computeModifiers(killerPerkIds, killerAddonIds),
      this.mode === "killer"
    );
    this.killer.perkIds = killerPerkIds;
    this.killer.addonIds = killerAddonIds;
    const hexTotemTypes = [];
    if (this.killer.mods?.hexRuin) hexTotemTypes.push("ruin");
    if (this.killer.mods?.devourHope) hexTotemTypes.push("devour");
    hexTotemTypes.push(...ORIGINAL_HEX_IDS.filter(id => this.killer.mods?.originalPerks?.includes(id)));
    for (const hexType of hexTotemTypes) {
      const totem = this.totems.find((item) => !item.cleansed && !item.hex);
      if (totem) { totem.hex = true; totem.hexType = hexType; }
    }
    this.killer.color = this.mode === "killer" ? PLAYER_KILLER_COLOR : this.killerDef.color;
    initKillerAI(this, this.killer);
    if (this.killer.mods?.corruptBlock) {
      const blocked = [...this.generators].sort((a, b) =>
        I.dist(this.killer.x, this.killer.y, b.x, b.y) - I.dist(this.killer.x, this.killer.y, a.x, a.y)
      ).slice(0, 3);
      for (const gen of blocked) { gen.blockedUntil = 120; gen.corruptBlocked = true; }
      this.pushMessage("Corrupt Intervention: the three farthest generators are blocked.");
    }
  }

  // ---------- loop ----------
  start() {
    if (this.running || this.ended) return;
    this.running = true;
    if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
      try {
        this.longTaskObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            this.debug.longTaskMs = Math.max(this.debug.longTaskMs, entry.duration);
            this.debug.longTaskCount += 1;
            this.longTaskEntries.push({ startTime: entry.startTime, duration: entry.duration });
          }
        });
        this.longTaskObserver.observe({ type: "longtask", buffered: true });
      } catch (error) {
        this.longTaskObserver = null;
      }
    }
    this.last = performance.now();
    this.acc = 0;
    this.raf = requestAnimationFrame(this.frame);
    if (this.audio) {
      this.audio.init();
      this.audio.startAmbient();
    }
    this.emitSnapshot(true);
  }

  frame(now) {
    if (!this.running) return;
    const callbackStart = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.12) dt = 0.12;
    if (dt < 0) dt = 0;
    const frameMs = dt * 1000;
    this.debug.frameMs = this.debug.frameMs * 0.9 + frameMs * 0.1;
    this.debug.fps = Math.min(240, 1000 / Math.max(1, this.debug.frameMs));

    if (!this.paused && !this.ended) {
      this.acc += dt;
      let steps = 0;
      const updateStart = performance.now();
      const maxSteps = 5;
      while (this.acc >= FIXED_STEP && steps < maxSteps && !this.ended && !this.paused && this.running) {
        this.update(FIXED_STEP);
        if (this.input?.endFrame) this.input.endFrame();
        this.acc -= FIXED_STEP;
        steps++;
      }
      if (steps === maxSteps) this.acc = 0;
      const updateCost = performance.now() - updateStart;
      this.debug.updateMs = this.debug.updateMs * 0.85 + updateCost * 0.15;
    }
    if ((this.paused || this.ended) && this.input?.endFrame) this.input.endFrame();

    if (this.renderer) {
      const renderStart = performance.now();
      this.renderer.render();
      const renderCost = performance.now() - renderStart;
      this.debug.renderMs = this.debug.renderMs * 0.85 + renderCost * 0.15;
    }

    this.snapshotTimer -= dt;
    if (this.snapshotTimer <= 0 && !this.ended) {
      this.snapshotTimer = this.snapshotInterval;
      const cutoff = performance.now() - 30000;
      while (this.longTaskEntries.length && this.longTaskEntries[0].startTime < cutoff) this.longTaskEntries.shift();
      this.debug.longTaskRecentCount = this.longTaskEntries.length;
      this.debug.longTaskRecentMax = this.longTaskEntries.reduce((max, entry) => Math.max(max, entry.duration), 0);
      const snapshotStart = performance.now();
      this.emitSnapshot();
      const snapshotCost = performance.now() - snapshotStart;
      this.debug.snapshotMs = this.debug.snapshotMs * 0.85 + snapshotCost * 0.15;
    }
    const callbackCost = performance.now() - callbackStart;
    this.debug.callbackMs = this.debug.callbackMs * 0.85 + callbackCost * 0.15;
  }

  setPaused(p) {
    if (p && !this.paused) this.input?.reset?.();
    this.paused = p;
    this.last = performance.now();
    this.acc = 0;
  }

  setSettings(settings) {
    this.settings = settings;
    if (this.audio) {
      this.audio.setEnabled(!!settings.sound);
      if (settings.sound && this.audio.ctx && !this.audio.ambientNodes) this.audio.startAmbient();
    }
  }

  destroy() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.longTaskObserver) this.longTaskObserver.disconnect();
    if (this.input && this.input.detach) this.input.detach();
    if (this.renderer) this.renderer.destroy();
    if (this.audio) this.audio.stopAmbient();
  }

  // One shared rule protects the recorder-controlled Survivor across all damage systems.
  isSurvivorInvincible(s) {
    return !!s && s.isPlayer && this.mode === "survivor" &&
      (!!this.cheats?.godMode || !!this.recorderInvincibilityActive);
  }

  enforceRecorderInvincibility() {
    const s = this.playerSurvivor;
    if (!this.isSurvivorInvincible(s)) return;
    const safeStatus = this.recorderInvincibilityStatus || "healthy";
    if (s.hookId) {
      const hook = this.hooks.find((item) => item.id === s.hookId);
      if (hook) hook.survivorId = null;
    }
    if (this.killer?.carryingId === s.id) {
      this.killer.carryingId = null;
      if (this.killer.status === "carrying") this.killer.status = "idle";
      if (this.killer.action?.survivorId === s.id) this.killer.action = null;
    }
    for (const locker of this.lockers) if (locker.occupantId === s.id) locker.occupantId = null;
    if (["downed", "carried", "hooked", "sacrificed"].includes(s.status)) s.status = safeStatus;
    s.hookId = null;
    s.hookedBy = null;
    s.hookStage = 0;
    s.hookTimer = 0;
    s.bleedoutStarted = false;
    s.bleedoutTimer = 90;
    s.pinnedUntil = 0;
    s.inLockerId = null;
    s.carriedBy = null;
    s.hasImplant = false;
    s.infection = 0;
    s.implantTimer = 0;
    s.implantMax = 0;
    s.statusEffects = {};
    s.vault = null;
  }

  // ---------- helpers used by AI / interactions ----------
  getPathOpts() {
    if (this._opts) return this._opts;
    const openGates = { left: false, right: false };
    for (const g of this.gates) openGates[g.side] = !!g.open;
    const extraBlocked = new Set();
    for (const p of this.pallets) if (p.state === "down") extraBlocked.add(p.ty * MAP_W + p.tx);
    for (const l of this.lockers) extraBlocked.add(l.ty * MAP_W + l.tx);
    this._opts = { openGates, extraBlocked };
    return this._opts;
  }

  // Derive the pickup lock from the active action so every cancellation releases it.
  isPickupLocked(s) {
    const k = this.killer;
    return !!s && s.kind === "survivor" && k?.action?.type === "pickup" &&
      k.action.survivorId === s.id && !s.vault && this.canKillerAction(k, "pickup", k.action);
  }

  moveEntity(entity, vx, vy, dt) {
    if (this.isPickupLocked(entity)) {
      entity.vx = 0; entity.vy = 0;
      return;
    }
    if (entity.vault) return;
    const opts = this.getPathOpts();
    const nx = entity.x + vx * dt;
    const ny = entity.y + vy * dt;
    const r = resolveCollision(this.map, nx, ny, entity.radius, opts);
    entity.x = r.x;
    entity.y = r.y;
    entity.vx = vx;
    entity.vy = vy;
  }

  resolveActorCollisions() {
    const actors = [this.killer, ...this.survivors].filter((actor) =>
      actor && !actor.vault && !actor.inLockerId &&
      !["hooked", "carried", "escaped", "sacrificed", "dormant"].includes(actor.status)
    );
    const pickupTarget = this.survivors.find(s => this.isPickupLocked(s));
    const anchored = actor => !!pickupTarget && (actor === pickupTarget || actor === this.killer);
    for (let i = 0; i < actors.length; i++) {
      for (let j = i + 1; j < actors.length; j++) {
        const a=actors[i],b=actors[j];
        if(a.kind==="survivor"&&b.kind==="survivor"&&this.gates.some(g=>g.open&&Math.hypot(a.x-g.x,a.y-g.y)<100&&Math.hypot(b.x-g.x,b.y-g.y)<100))continue;
        const survivor=a.kind==="survivor"?a:b.kind==="survivor"?b:null;
        const killer=a.kind==="killer"?a:b.kind==="killer"?b:null;
        if(survivor&&killer&&this.time<(survivor.killerCollisionIgnoreUntil||0))continue;
        let dx = b.x - a.x, dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        const min = a.radius + b.radius;
        if (d >= min) continue;
        if (d < 0.001) { dx = 1; dy = 0; d = 1; }
        const aLocked = anchored(a), bLocked = anchored(b);
        if (aLocked && bLocked) continue;
        const push = min - d;
        const nx = dx / d, ny = dy / d;
        if (!aLocked) {
          const amount = bLocked ? push : push * 0.5;
          const ar = resolveCollision(this.map, a.x - nx * amount, a.y - ny * amount, a.radius, this.getPathOpts());
          a.x = ar.x; a.y = ar.y;
        }
        if (!bLocked) {
          const amount = aLocked ? push : push * 0.5;
          const br = resolveCollision(this.map, b.x + nx * amount, b.y + ny * amount, b.radius, this.getPathOpts());
          b.x = br.x; b.y = br.y;
        }
      }
    }
  }

  resolveEntityPos(entity, x, y) {
    return resolveCollision(this.map, x, y, entity.radius, this.getPathOpts());
  }

  isSolidFor(entity, x, y) {
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    return this.map.isBlockedTile(tx, ty, this.getPathOpts());
  }

  dropPallet(s, pallet) {
    const ok = I.dropPallet(this, s, pallet);
    if (ok) this._opts = null;
    return ok;
  }

  addClue(x, y, type) {
    I.addClue(this, x, y, type);
  }

  alertKillerTo(x, y, type) {
    if (this.mode !== "killer") return;
    this.alerts.push({ x, y, type, t: this.time });
    if (this.alerts.length > 12) this.alerts.shift();
  }

  pushMessage(_text) {
    // Event feedback is communicated through the HUD, portraits, objectives and world state.
    // Keep the legacy call sites harmless without creating transient clutter.
  }

  showPlayerFeedback(text, tone = "info") {
    this.playerFeedback = { text, tone, expiresAt: this.time + 2.5 };
  }

  spawnBurst(x, y, color, count) {
    if (this.particles.length > 90) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 70;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color,
        size: 2 + Math.random() * 2,
      });
    }
  }

  stunKiller(dur) {
    const k = this.killer;
    if (!k || k.status === "stunned") return;
    const mods = k.mods || this.emptyMods;
    const d = dur * (1 - (mods.stunResist || 0)) * originalFactor(this,k,"stunDuration");
    originalEvent(this,k,"stunned");
    if (k.carryingId) I.dropCarried(this, k, "stun");
    k.vault = null;
    k.action = null;
    k.abilityState = null;
    k.attack.phase = "ready";
    k.attack.timer = 0;
    k.attack.cooldown = 0;
    k.status = "stunned";
    k.stunTimer = d;
    k.vx = 0;
    k.vy = 0;
    for (const p of this.pallets) p.breakProgress = 0;
    this.audio.stun();
    this.spawnBurst(k.x, k.y, "#fbbf24", 10);
  }

  getRecorderActor() {
    return this.mode === "killer" ? this.killer : this.playerSurvivor;
  }

  isRecorderActor(entity) {
    return !!this.recorderEnabled && !!entity && entity === this.getRecorderActor();
  }

  recorderScale(entity, channel) {
    if (!this.isRecorderActor(entity)) return 1;
    const value = Number(this.recorderTuning?.[channel]);
    return Number.isFinite(value) ? Math.max(channel === "pace" ? 0.5 : 0, Math.min(channel === "pace" ? 4 : 5, value)) : 1;
  }

  applyRecorderCommand(packet) {
    if (!this.recorderEnabled || !packet || packet.v !== 7 || !this.getRecorderActor()) return { ok: false, reason: "recorder-only actor unavailable" };
    const clamp = (value, min, max) => { const n = Number(value); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 1; };
    const channels = { PACE: ["pace", 0.5, 4], GEN: ["generator", 0.25, 5], GATE: ["gate", 0.25, 5], HATCH: ["hatch", 0.25, 5], RECHARGE: ["recharge", 0.25, 5], COOLDOWN: ["cooldown", 0.25, 5], PERK: ["perk", 0, 4] };
    const entry = channels[packet.op];
    if (entry) {
      if (packet.op === "GATE" && this.mode !== "survivor") return { ok: false, reason: "gate opening is survivor-only" };
      if (packet.op === "RECHARGE" && this.mode !== "killer") return { ok: false, reason: "recharge is killer-only" };
      this.recorderTuning[entry[0]] = clamp(packet.q, entry[1], entry[2]);
      if (packet.op === "PERK") this.refreshRecorderPerkMods();
      return { ok: true, channel: entry[0], value: this.recorderTuning[entry[0]] };
    }
    if (packet.op === "WARD") {
      if (this.mode !== "survivor") return { ok: false, reason: "protection is survivor-only" };
      this.recorderInvincibilityActive = !!packet.e;
      if (packet.e) this.recorderInvincibilityStatus = this.playerSurvivor?.status || "healthy";
      return { ok: true, channel: "protection", value: !!packet.e };
    }
    return { ok: false, reason: "opcode not allow-listed" };
  }

  advanceRecorderCooldowns(dt) {
    const actor = this.getRecorderActor();
    if (!this.recorderEnabled || this.mode !== "survivor" || !actor) return;
    const scale = this.recorderScale(actor, "cooldown");
    if (scale === 1) return;
    for (const key of ["deadHardReadyAt", "chasePerkReadyAt", "postVaultReadyAt"]) {
      const readyAt = Number(actor[key]) || 0;
      if (readyAt > this.time) actor[key] = Math.max(this.time, readyAt - dt * (scale - 1));
    }
  }

  refreshRecorderPerkMods() {
    if (!this.recorderEnabled) return;
    const actor = this.getRecorderActor();
    const base = this.mode === "killer"
      ? computeModifiers(this.config.perks || [], this.config.killerAddons || [])
      : computeModifiers(this.config.perks || [], this.config.addons || []);
    const scale = this.recorderTuning.perk;
    const tuned = Object.fromEntries(Object.entries(base).map(([key, value]) => [key, typeof value === "number" ? value * scale : value]));
    if (this.mode === "killer") actor.mods = tuned;
    else { this.playerMods = tuned; actor.mods = tuned; }
  }

  setCheat(name, value) {
    if (!(name in this.cheats)) return;
    this.cheats[name] = !!value;
    this.playerMods = computeModifiers(this.config.perks || [], this.config.addons || []);
    if (this.cheats.instantActions) for (const key of ["repairSpeed", "healSpeed", "selfHealSpeed", "reviveSpeed", "rescueSpeed", "vaultSpeed", "gateSpeed", "selfRecoverSpeed"]) this.playerMods[key] *= 8;
    if (name === "instantGens" && value) {
      for (const gen of this.generators) { gen.progress = 100; gen.repaired = true; gen.regressing = false; }
      this.gensDone = this.generators.length;
      this.powerExitGates();
    }
    if (name === "noCooldowns" && value) { this.killer.abilityCooldown = 0; this.killer.attack.cooldown = 0; this.killer.rushRecharges = []; }
    this.emitSnapshot(true);
  }

  startKillerAttack(k) {
    if (k.attack.phase !== "ready" || k.attack.cooldown > 0 || k.carryingId) return;
    if (k.status !== "idle" || k.vault || k.action || k.abilityState) return;
    const def = this.killerDef;
    // Small aim-assist: overlapping survivors receive priority over a marginal facing miss.
    let aim = k.facing;
    let nearest = null;
    let nearestDistance = Infinity;
    for (const s of this.survivors) {
      if ((s.status !== "healthy" && s.status !== "injured") || s.inLockerId) continue;
      const d = I.dist(k.x, k.y, s.x, s.y);
      if (d <= def.attackRange + s.radius + (this.cheats.longReach ? 28 : 16) && d < nearestDistance) {
        nearest = s;
        nearestDistance = d;
      }
    }
    if (nearest && (this.input.autoHit || nearestDistance <= def.attackRange + (this.cheats.longReach ? 24 : 10))) aim = Math.atan2(nearest.y - k.y, nearest.x - k.x);
    if (k.mods?.playWithFood && (k.playWithFoodTokens || 0) > 0) k.playWithFoodTokens--;
    k.attack.phase = "windup";
    k.attack.timer = def.attackWindup * (k.mods?.attackWindupMult || 1);
    k.attack.dirX = Math.cos(aim);
    k.attack.dirY = Math.sin(aim);
    this.audio.attackWhoosh();
  }

  rushCharges(k = this.killer) {
    return Math.max(0, (this.killerDef.ability.maxCharges || 2) - (k.rushRecharges || []).length);
  }

  updateRushRecharge(k, dt) {
    k.rushRecharges = this.cheats.noCooldowns ? [] : (k.rushRecharges || []).map(t => t - dt).filter(t => t > 0);
    k.abilityCooldown = this.rushCharges(k) > 0 ? 0 : Math.min(...k.rushRecharges);
  }

  startLunge(k, { mobilityOnly = false, targetId = null } = {}) {
    if (k.type !== "stalker" || k.abilityState || this.rushCharges(k) <= 0 || k.carryingId) return false;
    if (k.status !== "idle" || k.vault || k.action || k.attack.phase !== "ready") return false;
    const ab = this.killerDef.ability;
    if (!mobilityOnly) {
      if (k.mods?.playWithFood && (k.playWithFoodTokens || 0) > 0) k.playWithFoodTokens--;
    }
    k.rushRecharges ||= [];
    k.rushRecharges.push(ab.cooldown * (k.mods?.abilityCooldownMult || 1));
    this.updateRushRecharge(k, 0);
    k.abilityState = {
      type: "lunge", phase: "windup", windup: ab.windup * (k.mods?.attackWindupMult || 1),
      timer: ab.duration * (k.mods?.abilityDurationMult || 1),
      startAngle: k.facing, dirX: Math.cos(k.facing), dirY: Math.sin(k.facing),
      mobilityOnly, targetId, hitSet: new Set(),
    };
    k.vx = 0; k.vy = 0;
    k.stats.powerUses = (k.stats.powerUses || 0) + 1;
    if (mobilityOnly) k.stats.rushMobilityUses = (k.stats.rushMobilityUses || 0) + 1;
    else k.stats.rushAttacks = (k.stats.rushAttacks || 0) + 1;
    this.audio?.attackWhoosh();
    return true;
  }

  useKillerAbility(k) {
    if (k.abilityCooldown > 0 || k.abilityState) return;
    if (this.killerDef.id === "infector") return; // The stream is activated by holding the power input.
    if (this.killerDef.id === "stalker") {
      this.startLunge(k);
    } else {
      if (k.trapsLeft <= 0) {
        this.pushMessage("No traps left");
        return;
      }
      this.startKillerAction(k, "place_trap", {});
    }
  }

  // AI Infector uses the same sustained stream for a short controlled burst.
  shootSpores(k) {
    if (!k || k.abilityCooldown > 0 || (k.sporeCharge || 0) <= 0) return;
    if ((k.sporeAiFiringUntil || 0) <= this.time) {
      k.sporeWindup = 0;
    }
    k.sporeAiFiringUntil = this.time + 0.7;
  }

  updateSporeStream(dt) {
    if (this.isRecorderActor(this.killer)) dt *= this.recorderScale(this.killer, "pace") * this.recorderScale(this.killer, "recharge");
    if (this.killerType !== "infector") { this.sporeStream = null; return; }
    const k = this.killer;
    const ab = this.killerDef.ability;
    if (k.isPlayer && !this.config.simulationAI && this.input.aimDirection) k.facing = Math.atan2(this.input.aimDirection.y, this.input.aimDirection.x);
    const playerFiring = k.isPlayer && !this.config.simulationAI && this.input.isHeld("ability");
    const aiFiring = (!k.isPlayer || this.config.simulationAI) && this.time < (k.sporeAiFiringUntil || 0);
    const requested = (playerFiring || aiFiring) && k.status === "idle" && !k.carryingId && !k.action && !k.vault && k.attack.phase === "ready" && !k.sporeRecharging && k.abilityCooldown <= 0;
    if (!requested) {
      this.sporeStream = null;
      k.sporeWindup = 0;
      k.sporeEmitting = false;
      const regenRate = (k.sporeRecharging ? 100 / (ab.rechargeTime || 8) : 8) / (k.mods?.sporeRechargeMult || 1);
      k.sporeCharge = Math.min(100, (k.sporeCharge || 0) + regenRate * dt);
      if (k.sporeRecharging && k.sporeCharge >= 100) {
        k.sporeRecharging = false;
        k.abilityCooldown = 0;
      }
      return;
    }
    if ((k.sporeCharge || 0) <= 0) {
      k.sporeRecharging = true;
      this.sporeStream = null;
      k.sporeWindup = 0;
      return;
    }

    // A short visible charge-up precedes infection; movement is reduced during both wind-up and spray.
    const windupRemaining = Math.max(0, 0.45 - (k.sporeWindup || 0));
    k.sporeWindup = Math.min(0.45, (k.sporeWindup || 0) + dt);
    if (k.sporeWindup < 0.45 || dt <= windupRemaining) {
      this.sporeStream = null;
      return;
    }

    if (!k.sporeEmitting) { k.sporeEmitting = true; k.stats.powerUses = (k.stats.powerUses || 0) + 1; }
    const drain = (ab.chargeDrainPerSecond || 20) * (k.mods?.sporeChargeDrainMult || 1);
    const chargeBefore = k.sporeCharge || 0;
    const activeDt = Math.min(dt - windupRemaining, chargeBefore / drain);
    k.sporeCharge = Math.max(0, chargeBefore - drain * activeDt);
    const angle = k.facing || 0;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const sx = k.x + dx * 18, sy = k.y + dy * 18;
    let length = (ab.streamRange || 330) * (k.mods?.sporeRangeMult || 1);
    const streamOpts = { ...this.getPathOpts(), radius: 1 };
    // Include dynamic obstacles, and stop even if the emitter itself is against a wall.
    for (let d = 0; d <= length; d += 4) {
      if (this.map.isSolidAt(sx + dx * d, sy + dy * d, streamOpts)) {
        length = Math.max(0, d - 4);
        break;
      }
    }
    const ex = sx + dx * length, ey = sy + dy * length;
    const width = (ab.streamWidth || 23) * (k.mods?.sporeWidthMult || 1);
    this.sporeStream = { x1: sx, y1: sy, x2: ex, y2: ey, width, angle };

    const segLenSq = Math.max(1, (ex - sx) ** 2 + (ey - sy) ** 2);
    for (const survivor of this.survivors) {
      if (this.isSurvivorInvincible(survivor)) continue;
      const corruptPurge = this.time < (k.corruptPurgeUntil || 0);
      if ((survivor.hasImplant && !corruptPurge) || !["healthy", "injured"].includes(survivor.status) || survivor.inLockerId) continue;
      if ((survivor.x-k.x)*dx+(survivor.y-k.y)*dy < 0 ||
          !pathClear(this.map,k.x,k.y,survivor.x,survivor.y,streamOpts)) continue;
      if (length <= 0 || (survivor.x - sx) * dx + (survivor.y - sy) * dy > length + survivor.radius) continue;
      const t = Math.max(0, Math.min(1, ((survivor.x - sx) * (ex - sx) + (survivor.y - sy) * (ey - sy)) / segLenSq));
      const px = sx + (ex - sx) * t, py = sy + (ey - sy) * t;
      if (I.dist(px, py, survivor.x, survivor.y) > width + survivor.radius) continue;
      if (corruptPurge) {
        if (this.time >= (survivor.corruptPurgeHitAt || 0)) {
          survivor.corruptPurgeHitAt = this.time + 2.3;
          if (I.applyHit(this, k, survivor)) this.spawnBurst(survivor.x, survivor.y, "#fb7185", 5);
        }
      } else {
        survivor.infection = Math.min(100, (survivor.infection || 0) + (ab.infectionPerSecond || 38) * activeDt * (k.mods?.sporeInfectionMult || 1));
        survivor.infectionLastHitAt = this.time;
        if (this.time >= (survivor.sporeSplashAt || 0)) {
          survivor.sporeSplashAt = this.time + 0.35;
          this.spawnBurst(survivor.x, survivor.y, "#a3e635", 2);
        }
        if (survivor.infection >= 100 && !survivor.hasImplant) this.implantSurvivor(survivor, k);
      }
    }

    if (k.sporeCharge <= 0.001) {
      k.sporeCharge = 0;
      k.sporeRecharging = true;
      k.abilityCooldown = (ab.rechargeTime || 8) * (k.mods?.sporeRechargeMult || 1);
      this.sporeStream = null;
      this.pushMessage("Spore tank empty — recharging");
    }
  }

  consumeCorruptedStation(k, box) {
    if (k.type !== "infector" || k.status !== "idle" || k.carryingId || k.action ||
        k.abilityState || k.attack.phase !== "ready" || !box?.corrupted ||
        !this.removalBoxes.includes(box) || I.dist(k.x,k.y,box.x,box.y) >= 52) return false;
    box.corrupted = false;
    k.corruptPurgeUntil = this.time + 45 * (k.mods?.sporeCorruptDurationMult || 1);
    this.pushMessage("Corrupt Purge acquired! Your spores can now injure and down Survivors.");
    this.spawnBurst(k.x,k.y,"#fb7185",14);
    return true;
  }

  canKillerAction(k, type, data = {}) {
    if (!k || ["stunned","vaulting","dormant"].includes(k.status) || k.abilityState || k.attack.phase !== "ready") return false;
    const near = (obj, range) => !!obj && I.dist(k.x,k.y,obj.x,obj.y) < range;
    if (type === "hook") {
      const h = this.hooks.find(h => h.id === data.hookId);
      const target = this.survivors.find(s => s.id === data.survivorId);
      return near(h,48) && !!target && target.status === "carried" && k.carryingId === target.id &&
        !h.survivorId && this.time >= (h.cooldownUntil || 0) && this.time >= (h.sabotagedUntil || 0);
    }
    if (type === "break_pallet") {
      const p = this.pallets.find(p => p.id === data.palletId);
      return near(p,50) && p.state === "down";
    }
    if (k.carryingId) return false;
    if (type === "pickup") {
      const s = this.survivors.find(s => s.id === data.survivorId);
      return near(s,PICKUP_RANGE) && !this.isSurvivorInvincible(s) && !s.inLockerId && !s.vault &&
        (s.status === "downed" || (s.status === "injured" && this.time < (s.pinnedUntil || 0))) &&
        pathClear(this.map,k.x,k.y,s.x,s.y,{...this.getPathOpts(),radius:1});
    }
    if (type === "kick_gen") {
      const g = this.generators.find(g => g.id === data.genId);
      return near(g,52) && !this.powerOn && !g.repaired && !g.blockedPermanently &&
        this.time >= (g.blockedUntil || 0) && !g.kickLocked && g.regressionEvents < 8 && g.progress > 0 && g.repairingIds.length === 0;
    }
    if (type === "open_locker") return near(this.lockers.find(l => l.id === data.lockerId),50);
    if (type === "close_hatch") return near(this.hatch,50) && this.hatch.open &&
      pathClear(this.map,k.x,k.y,this.hatch.x,this.hatch.y,{...this.getPathOpts(),radius:1});
    if (type === "place_trap") return k.type === "trapper" && k.trapsLeft > 0 && !this.isSolidFor(k,k.x,k.y) &&
      !this.traps.some(t => I.dist(k.x,k.y,t.x,t.y) < 32);
    return false;
  }

  // Acquire a pickup on the actual simulation tick, before separation or another
  // movement update can move an eligible target out of reach.
  tryAIPickup(k = this.killer, preferred = null) {
    if (!k || (k.isPlayer && !this.config.simulationAI) || k.action || k.vault || k.abilityState ||
        k.carryingId || k.status !== "idle" || k.attack.phase !== "ready") return false;
    const eligible = s => this.canKillerAction(k,"pickup",{survivorId:s.id});
    const target = preferred && eligible(preferred) ? preferred :
      this.survivors.filter(eligible).sort((a,b)=>I.dist(k.x,k.y,a.x,a.y)-I.dist(k.x,k.y,b.x,b.y))[0];
    if (!target || !this.startKillerAction(k,"pickup",{survivorId:target.id})) return false;
    k.ai.state = "pickup"; k.ai.targetId = target.id;
    k.path = null; k.ai.pathTimer = 0;
    return true;
  }

  startKillerAction(k, type, data) {
    if (k.action || k.status === "stunned" || k.status === "vaulting" || k.attack.phase !== "ready") return;
    if (k.abilityState || !this.canKillerAction(k,type,data)) return false;
    if (type === "place_trap" && k.abilityCooldown > 0) return false;
    const mods = k.mods || this.emptyMods;
    let duration = 0.5;
    const fireUpMultiplier = mods.fireUp ? 1 + 0.08 * Math.min(5, k.fireUpStacks || 0) : 1;
    if (type === "pickup") duration = 0.45 / fireUpMultiplier;
    else if (type === "hook") {
      const hook = this.hooks.find((item) => item.id === data.hookId);
      if (!hook || this.time < (hook.sabotagedUntil || 0)) return;
      duration = 0.65;
    }
    else if (type === "break_pallet") {
      const p = this.pallets.find((pl) => pl.id === data.palletId);
      if (!p || p.state !== "down") return;
      duration = this.killerDef.palletBreakTime / ((mods.palletBreakSpeed || 1) * fireUpMultiplier);
    } else if (type === "kick_gen") duration = 1.1 / ((mods.palletBreakSpeed || 1) * fireUpMultiplier);
    else if (type === "close_hatch") duration = 0.85;
    else if (type === "place_trap") {
      if (k.trapsLeft <= 0) return;
      duration = 0.7 * (mods.trapPlaceTimeMult || 1);
    } else if (type === "open_locker") duration = 0.5;
    if (type === "break_pallet") duration /= originalFactor(this,k,"breakPallet");
    if (type === "kick_gen") duration /= originalFactor(this,k,"kickSpeed");
    if (this.cheats.instantActions) duration = 0.12;
    if (type === "close_hatch") duration /= this.recorderScale(k, "hatch");
    k.action = { type, timer: 0, duration, ...data };
    k.vx = 0;
    k.vy = 0;
    if (type === "pickup") {
      const target = this.survivors.find(s => s.id === data.survivorId);
      I.clearSurvivorWork(target);
      target.path = null;
      target.vx = 0; target.vy = 0;
      target.wasRunning = false;
    }
    if (type === "place_trap") k.abilityCooldown = this.killerDef.ability.cooldown * (mods.abilityCooldownMult || 1);
    return true;
  }

  placeTrap(k) {
    const ab = this.killerDef.ability;
    if (!this.canKillerAction(k,"place_trap")) return false;
    k.trapsLeft--;
    const trap = createTrap(k.x, k.y, k.id);
    trap.armTimer = ab.armTime / (k.mods?.trapArmSpeed || 1);
    trap.armDuration = trap.armTimer;
    trap.radius = (trap.radius || 18) * Math.min(1.6, k.mods?.trapRadiusMult || 1);
    if ((!k.isPlayer || this.config.simulationAI) && k.ai && k.ai.trapSpots) {
      let best = null;
      let bd = 30;
      for (const sp of k.ai.trapSpots) {
        if (sp.placed || this.isSolidFor(k,sp.x,sp.y) || this.traps.some(t => I.dist(sp.x,sp.y,t.x,t.y) < 32)) continue;
        const d = I.dist(k.x, k.y, sp.x, sp.y);
        if (d < bd && pathClear(this.map,k.x,k.y,sp.x,sp.y,this.getPathOpts())) {
          bd = d;
          best = sp;
        }
      }
      if (best) {
        best.placed = true;
        trap.spotIndex = k.ai.trapSpots.indexOf(best);
      }
    }
    this.traps.push(trap);
    k.stats.trapsPlaced++;
    k.stats.powerUses = (k.stats.powerUses || 0) + 1;
    k.abilityCooldown = ab.cooldown * (k.mods?.abilityCooldownMult || 1);
    this.audio.tone(240, 0.12, "triangle", 0.16);
    this.pushMessage(`${k.isPlayer ? "You" : k.name} placed a trap`);
    return true;
  }

  activateAdrenaline(s) {
    if (!s || !this.powerOn || s.adrenalineUsed) return false;
    const mods = s.isPlayer ? this.playerMods : (s.mods || this.emptyMods);
    if (!(mods.endgameHaste > 1)) return false;
    if (["hooked", "carried"].includes(s.status)) { s.adrenalinePending = true; return false; }
    if (!["healthy", "injured", "downed"].includes(s.status)) return false;
    if (s.status === "downed") s.status = "injured";
    else if (s.status === "injured") s.status = "healthy";
    s.healProgress = 0;
    s.recoverProgress = 0;
    s.selfHealing = false;
    s.adrenalinePending = false;
    s.adrenalineUsed = true;
    s.hasteUntil = this.time + mods.endgameHasteTime;
    s.hasteMult = mods.endgameHaste;
    this.applyStatusEffect(s, "haste", mods.endgameHasteTime);
    // Adrenaline can activate while Exhausted and applies a fresh Exhausted timer.
    this.applyStatusEffect(s, "exhausted", 40);
    if (s.isPlayer) this.pushMessage("Adrenaline activated!");
    this.spawnBurst(s.x, s.y, "#facc15", 8);
    return true;
  }

  isHexActive(hexType) {
    return (this.totems || []).some((totem) => totem.hex && !totem.cleansed && totem.hexType === hexType);
  }

  cleanseTotem(totem, survivor) {
    if (!totem || totem.cleansed) return false;
    totem.cleansed = true;
    totem.hex = false;
    totem.cleanseProgress = 0;
    if (survivor && (survivor.mods?.clairvoyance || (survivor.isPlayer && this.playerMods.clairvoyance))) {
      survivor.clairvoyanceReady = true;
      this.pushMessage("Clairvoyance is ready — use your ability to read nearby Auras.");
    } else {
      this.pushMessage(totem.hexType ? "Hex Totem cleansed." : "Dull Totem cleansed.");
    }
    if (totem.hexType === "noed") {
      this.killer.noedActive = false;
      for (const s of this.survivors) delete s.statusEffects.exposed;
    }
    if (totem.hexType === "devour") {
      this.killer.devourTokens = 0;
      for (const s of this.survivors) delete s.statusEffects.exposed;
    }
    return true;
  }

  applyStatusEffect(entity, effect, duration) {
    if (!entity || !effect || duration <= 0) return;
    const allowedSides = STATUS_EFFECT_SIDES[effect];
    if (!allowedSides || !allowedSides.includes(entity.kind)) return;
    const current = entity.statusEffects?.[effect];
    entity.statusEffects = { ...(entity.statusEffects || {}), [effect]: Math.max(current || 0, duration) };
  }

  hasStatusEffect(entity, effect) { return (entity?.statusEffects?.[effect] || 0) > 0; }

  getSurvivorMovementSpeed(s, running = true, baseOverride = null) {
    if (this.isPickupLocked(s)) return 0;
    const mods = s.mods || (s.isPlayer ? this.playerMods : this.emptyMods);
    let speed = baseOverride ?? (running ? SURVIVOR_BASE.runSpeed : SURVIVOR_BASE.walkSpeed);
    if (s.status === "downed") return SURVIVOR_BASE.crawlSpeed * (mods.crawlSpeed || 1) * originalFactor(this,s,"crawl");
    if (I.dist(s.x, s.y, this.killer.x, this.killer.y) > 300) speed *= mods.outsideTerrorSpeed || 1;
    if (this.powerOn) speed *= mods.endgameRunSpeed || 1;
    if (running) speed *= mods.runSpeed || 1;
    else speed *= mods.walkSpeed || 1;
    if (running && s.status === "injured") speed *= mods.injuredHaste || 1;
    if (this.config.simulationBalance === "survivor_favored") speed *= 1.06;
    else if (this.config.simulationBalance === "killer_favored") speed *= 0.94;
    if (s.status === "injured") speed *= mods.injuredRunSpeed || 1;
    const obsession = this.survivors.find((survivor) => survivor.id === this.obsessionId);
    if (s.bloodPactHasteActive && obsession && I.dist(s.x, s.y, obsession.x, obsession.y) <= 16 * 28) speed *= 1.07;
    if (s.hasImplant) speed *= (this.killerDef.implant?.moveSpeedMult || 0.8) * (this.killer.mods?.implantMoveMult || 1);
    if (this.hasStatusEffect(s, "hindered")) speed *= 0.85;
    speed *= Math.max(this.time < (s.hasteUntil || 0) ? s.hasteMult || 1 : 1, originalSurvivorHaste(this,s));
    speed *= originalFactor(this,s,"survivorMove",{running});
    if (this.cheats.speedBoost) speed *= 1.45;
    if (this.cheats.superSpeed) speed *= 2.25;
    return speed;
  }

  canSelfHeal(s) {
    if (!I.canWork(this, s) || s.status !== "injured" || this.hasStatusEffect(s, "broken")) return false;
    const mods = s.mods || (s.isPlayer ? this.playerMods : this.emptyMods);
    return !mods.noMither && ((s.itemId === "medkit" && (s.itemCharges || 0) > 0) || originalFlag(this,s,"selfHeal"));
  }

  canDeadHard(s, running) {
    const mods = s.isPlayer ? this.playerMods : (s.mods || this.emptyMods);
    return !!mods.deadHard && running && s.status === "injured" && Number.isFinite(s.unhookedAt) && this.time >= s.unhookedAt && this.time - s.unhookedAt <= 10 && this.time >= (s.deadHardReadyAt || 0) && !this.hasStatusEffect(s, "exhausted");
  }

  activateDeadHard(s, running) {
    if (!this.canDeadHard(s, running)) return false;
    s.enduranceUntil = this.time + 0.5;
    s.enduranceAvailable = true;
    s.deadHardReadyAt = this.time + 40 / this.recorderScale(s, "cooldown");
    this.applyStatusEffect(s, "exhausted", 40);
    s.stats.abilityUses = (s.stats.abilityUses || 0) + 1;
    this.pushMessage("Dead Hard — Endurance!");
    if (s.isPlayer && !this.config.simulationAI) this.showPlayerFeedback("Dead Hard active", "success");
    return true;
  }

  playerPerkState(s, id) {
    const equipped = !!s?.isPlayer && this.mode === "survivor" && (this.config.perks || []).includes(id);
    if (!equipped) return { equipped, ready: false, reason: "Not equipped" };
    if (!["healthy", "injured"].includes(s.status) || s.inLockerId || s.vault || s.skillCheck || this.time < (s.pinnedUntil || 0))
      return { equipped, ready: false, reason: "Cannot activate now" };
    if (id === "dead_hard") {
      if (this.canDeadHard(s, this.input?.isHeld?.("run"))) return { equipped, ready: true, reason: "Ready" };
      if (this.time < (s.deadHardReadyAt || 0) || this.hasStatusEffect(s, "exhausted")) return { equipped, ready: false, reason: "Exhausted" };
      return { equipped, ready: false, reason: "Run while injured within 10s of unhook" };
    }
    if (id === "clairvoyance") return { equipped, ready: !!s.clairvoyanceReady, reason: s.clairvoyanceReady ? "Ready" : "Cleanse a totem first" };
    if (id === "wiretap") {
      const charge = Math.min(50, s.wiretapRepairCharge || 0);
      const target = this.generators.filter(gen=>!gen.repaired && I.dist(s.x,s.y,gen.x,gen.y)<56).sort((a,b)=>I.dist(s.x,s.y,a.x,a.y)-I.dist(s.x,s.y,b.x,b.y))[0];
      return { equipped, ready: charge >= 50 && !!target, reason: charge < 50 ? `Repair charge ${Math.floor(charge)}/50` : target ? "Ready" : "Move near a generator", target };
    }
    return { equipped: false, ready: false, reason: "Unavailable" };
  }

  activatePlayerPerk(s, id) {
    const state = this.playerPerkState(s, id);
    if (!state.equipped) return false;
    if (!state.ready) { this.showPlayerFeedback(state.reason, "warning"); return false; }
    if (id === "dead_hard") return this.activateDeadHard(s, this.input.isHeld("run"));
    if (id === "clairvoyance") {
      s.clairvoyanceReady = false; s.clairvoyanceUntil = this.time + 8;
      this.showPlayerFeedback("Clairvoyance active", "success");
    } else if (id === "wiretap") {
      const target = state.target;
      target.wiretapUntil = this.time + 120; target.wiretapOwnerId = s.id;
      s.wiretapRepairCharge = Math.max(0, s.wiretapRepairCharge - 50);
      this.showPlayerFeedback("Wiretap installed", "success");
    } else return false;
    s.stats.abilityUses = (s.stats.abilityUses || 0) + 1;
    this.audio?.click?.();
    return true;
  }

  updateCarryEscape(s, dt, struggling) {
    if (s.status !== "carried" || this.killer.carryingId !== s.id) return;
    const wiggleThreshold = this.killer.mods?.carryEscapeTimeMult || 1;
    if (struggling) {
      s.wiggle = Math.min(wiggleThreshold, (s.wiggle || 0) + dt * 0.07 * (this.killer.mods?.wiggleStrengthMult || 1));
      if (s.wiggle >= wiggleThreshold) I.dropCarried(this, this.killer, "wiggle");
    } else s.wiggle = Math.max(0, (s.wiggle || 0) - dt * 0.08);
  }

  attemptSelfUnhook(s) {
    if (!s || s.status !== "hooked" || s.hookStage !== 2 || (s.selfUnhookAttempts || 0) >= 3 || s.hookTimer <= 0 || this.time < (s.nextSelfUnhookAt || 0)) return false;
    const mods = s.mods || (s.isPlayer ? this.playerMods : this.emptyMods);
    const deliverance = !!mods.deliverance && !!s.deliveranceReady && !s.deliveranceUsed;
    const guaranteed = deliverance;
    s.selfUnhookAnimation = 0.65;
    s.nextSelfUnhookAt = this.time + 5;
    s.selfUnhookAttempts = (s.selfUnhookAttempts || 0) + 1;
    const success = guaranteed || Math.random() < 0.02;
    if (deliverance) {
      s.deliveranceUsed = true;
      s.deliveranceReady = false;
      this.applyStatusEffect(s, "broken", 120);
    }
    if (success) {
      s.selfUnhookSuccesses = (s.selfUnhookSuccesses || 0) + 1;
      I.rescueSurvivor(this, null, s);
      this.pushMessage(guaranteed ? "Guaranteed self-unhook!" : `${s.isPlayer ? "You" : s.name} escaped the hook!`);
    } else {
      s.selfUnhookFailures = (s.selfUnhookFailures || 0) + 1;
      s.hookTimer = Math.max(0, s.hookTimer - 1.5);
      if (s.hookTimer === 0) this.sacrificeSurvivor(s, this.killer);
    }
    return true;
  }

  updateStatusEffects(dt) {
    for (const entity of [...this.survivors, this.killer]) {
      if (entity.selfUnhookAnimation > 0) entity.selfUnhookAnimation = Math.max(0, entity.selfUnhookAnimation - dt);
      if (entity.kind === "survivor") {
        if (entity.deliverancePendingUntil > 0 && this.time >= entity.deliverancePendingUntil) {
          entity.deliveranceReady = true;
          entity.deliverancePendingUntil = 0;
          this.pushMessage?.(entity.isPlayer ? "Deliverance is ready!" : "");
        }
        if (entity.secondWindReadyAt > 0 && this.time >= entity.secondWindReadyAt) {
          entity.secondWindReadyAt = 0;
          if (entity.status === "injured") {
            entity.status = "healthy";
            entity.perkHitCount = 0;
            entity.healProgress = 0;
            delete entity.statusEffects?.broken;
            if (entity.isPlayer) this.pushMessage("Second Wind healed you!");
          }
        }
        if (entity.enduranceAvailable && this.time >= (entity.enduranceUntil || 0)) {
          entity.enduranceAvailable = false;
          entity.enduranceUntil = 0;
        }
      }
      if (!entity.statusEffects) continue;
      for (const [effect, remaining] of Object.entries(entity.statusEffects)) {
        if (remaining <= dt) delete entity.statusEffects[effect];
        else entity.statusEffects[effect] = remaining - dt;
      }
      if (entity.kind === "survivor" && this.hasStatusEffect(entity, "hemorrhage") && !entity.selfHealing && !entity.healingTargetId && entity.status === "injured") {
        entity.healProgress = Math.max(0, (entity.healProgress || 0) - dt * 0.012);
      }
    }
  }

  implantSurvivor(s, k) {
    const profile = this.killerDef.implant || {};
    s.hasImplant = true;
    s.infection = 100;
    s.implantCount = (s.implantCount || 0) + 1;
    const timers = [profile.firstTimer || 150, ...(profile.repeatTimers || [120, 90, 60, 30, 20])];
    s.implantMax = timers[Math.min(s.implantCount - 1, timers.length - 1)] * (k.mods?.implantTimerMult || 1);
    s.implantTimer = s.implantMax;
    s.removeProgress = 0;
    s.implantSearchProgress = 0;
    s.implantSearched = [];
    s.implantKeyBoxId = this.removalBoxes[Math.floor(Math.random() * Math.max(1, this.removalBoxes.length))]?.id || null;
    s.removingImplant = false;
    this.spawnBurst(s.x, s.y, "#a3e635", 12);
    this.pushMessage(`${s.isPlayer ? "You are" : s.name + " is"} fully infected. Search a Removal Station!`);
    this._opts = null;
  }

  clearImplant(s) {
    s.hasImplant = false;
    s.infection = 0;
    s.implantTimer = 0;
    s.implantMax = 0;
    s.removeProgress = 0;
    s.implantSearchProgress = 0;
    s.implantKeyBoxId = null;
    s.implantSearched = [];
    s.removingImplant = false;
    if (s.status === "healthy") s.status = "injured";
    this.applyStatusEffect(s, "exhausted", 12);
    this.pushMessage("Implant removed. The Infector remains in the trial.");
    this.spawnBurst(s.x, s.y, "#86efac", 8);
    this._opts = null;
  }

  updateInfections(dt) {
    this.updateStatusEffects(dt);
    if (this.killerType !== "infector") return;
    for (const s of this.survivors) {
      if (this.isSurvivorInvincible(s) || ["escaped","sacrificed"].includes(s.status)) continue;
      if (!s.hasImplant && (s.infection || 0) > 0 && this.time - (s.infectionLastHitAt || 0) > ((this.killerDef.implant.infectionDecayDelay || 12) * (this.killer.mods?.sporeDecayDelayMult || 1))) {
        s.infection = Math.max(0, s.infection - this.killerDef.implant.infectionDecayRate * (this.killer.mods?.sporeDecayMult || 1) * dt);
      }
      if (!s.hasImplant || s.status === "hooked" || s.status === "carried") continue;
      s.implantTimer = Math.max(0, (s.implantTimer || 0) - dt * (this.killer.mods?.implantDrainMult || 1));
      if (s.implantTimer <= 0) this.sacrificeSurvivor(s, this.killer);
    }
  }

  sacrificeSurvivor(s, k) {
    if (this.isSurvivorInvincible(s) || s.status === "sacrificed") return;
    if (s.status === "escaped") return;
    if (s.inLockerId) {
      const locker = this.lockers.find(l => l.id === s.inLockerId);
      if (locker?.occupantId === s.id) locker.occupantId = null;
      s.inLockerId = null;
    }
    if (k?.carryingId === s.id) { k.carryingId = null; k.action = null; k.status = "idle"; }
    s.carriedBy = null;
    s.pinnedUntil = 0;
    I.clearSurvivorWork(s);
    s.status = "sacrificed";
    s.hookStage = 3;
    s.hookTimer = 0;
    const hook = this.hooks.find((h) => h.id === s.hookId);
    if (hook) hook.survivorId = null;
    s.hookId = null;
    s.hookedBy = null;
    s.vault = null;
    if (k) {
      k.stats.sacrifices++;
      if (k.ai) k.ai.chaseTime = 0;
    }
    this.audio.sacrifice();
    this.spawnBurst(s.x, s.y, "#ef4444", 14);
    this.pushMessage(`${s.isPlayer ? "You were" : s.name + " was"} sacrificed`);
  }

  // ---------- update ----------
  update(dt) {
    if (this.ended || this.paused) return;
    this.time += dt;
    if (this.killer?.mods?.whispers) {
      const nearby = this.survivors.some((survivor) =>
        !["escaped", "sacrificed"].includes(survivor.status) && I.dist(this.killer.x, this.killer.y, survivor.x, survivor.y) <= 32 * 28
      );
      if (nearby && !this.killer.whispersActive) {
        this.pushMessage("Whispers: a Survivor is nearby.");
        this.audio.tone(620, 0.14, "sine", 0.12);
      }
      this.killer.whispersActive = nearby;
    }
    this.advanceRecorderCooldowns(dt);
    if (this.endgameCollapse && !this.ended) {
      this.endgameCollapse.remaining = Math.max(0, this.endgameCollapse.remaining - dt);
      if (this.endgameCollapse.remaining <= 0) {
        for (const survivor of this.survivors) if (survivor.status !== "escaped" && survivor.status !== "sacrificed") this.sacrificeSurvivor(survivor, this.killer);
        this.pushMessage("The Endgame Collapse has consumed the trial.");
      }
    }
    this._opts = null;
    const killerMods = this.killer.mods || this.emptyMods;
    const noedSpeed = this.killer.noedActive ? 1.04 : 1;
    const devourHaste = this.time < (this.killer.devourHasteUntil || 0) ? 1.05 : 1;
    const playWithFoodSpeed = killerMods.playWithFood ? 1 + 0.05 * Math.min(3, this.killer.playWithFoodTokens || 0) : 1;
    const killerPerkSpeed = (1 + (killerMods.speedPerGen || 0) * this.gensDone + Math.min(0.4, (killerMods.speedPerHook || 0) * this.killer.stats.hooks)) * playWithFoodSpeed * noedSpeed * devourHaste;
    const trackingHealing = killerMods.trackHealing && this.survivors.some((s) => s.selfHealing || s.healingTargetId);
    const failureHaste = this.time < (this.killer.perkHasteUntil || 0) ? (killerMods.skillFailSpeedBoost || 1) : 1;
    const activelyChasing = this.killer.isPlayer && !this.config.simulationAI
      ? !this.killer.carryingId && this.survivors.some(s => ["healthy","injured"].includes(s.status) && !s.inLockerId && I.dist(this.killer.x,this.killer.y,s.x,s.y) < 180 && hasLOS(this.map,this.killer.x,this.killer.y,s.x,s.y))
      : this.killer.ai?.state === "chase";
    const chaseMultiplier = (activelyChasing ? (killerMods.chaseSpeed || 1) : 1) * originalFactor(this,this.killer,"killerMove");
    const recovery = this.killer.attack.phase === "recover" ? this.killer.attack : null;
    let recoverySpeed = 1;
    if (recovery) {
      const duration = Math.max(0.001, recovery.recoveryDuration || recovery.timer || 1);
      const progress = Math.max(0, Math.min(1, 1 - recovery.timer / duration));
      const floorSpeed = recovery.recoveryMinSpeed || 0.125;
      const smooth = (v) => v * v * (3 - 2 * v);
      if (progress < 0.25) recoverySpeed = 0.5 - (0.5 - floorSpeed) * smooth(progress / 0.25);
      else if (progress <= 0.75) recoverySpeed = floorSpeed;
      else recoverySpeed = floorSpeed + (0.5 - floorSpeed) * smooth((progress - 0.75) / 0.25);
    }
    const simulationBalance = this.config.simulationBalance === "survivor_favored" ? 0.9 : this.config.simulationBalance === "killer_favored" ? 1.12 : 1;
    this.killer.speed = this.killerDef.speed * (killerMods.moveSpeedMult || 1) * simulationBalance * Math.min(1.8, killerPerkSpeed * (this.powerOn ? (killerMods.endgameSpeed || 1) : 1) * failureHaste * (trackingHealing ? 1.12 : 1) * chaseMultiplier) * recoverySpeed * (1 + Math.min(0.15,(this.killer.ai?.bloodlust||0)*0.05)) * (this.hasStatusEffect(this.killer, "hindered") ? 0.85 : 1) * (this.hasStatusEffect(this.killer, "haste") ? 1.2 : 1) * (this.killerType === "infector" && (this.killer.sporeWindup > 0 || this.sporeStream) ? 0.82 : 1);
    this.killerAuraRange = Math.max(killerMods.auraRange || 0, this.powerOn ? (killerMods.endgameAuraRange || 0) : 0) * (killerMods.auraRangeMult || 1) + (killerMods.auraRangeBonus || 0);

    for (const s of this.survivors) {
      if (s.vault) I.updateVault(this, s, dt);
    }
    if (this.killer.vault) I.updateVault(this, this.killer, dt);

    this.tryAIPickup();
    // player input
    if (!this.config.simulationAI) {
      if (this.mode === "survivor") this.updatePlayerSurvivor(dt * this.recorderScale(this.playerSurvivor, "pace"));
      else this.updatePlayerKiller(dt * this.recorderScale(this.killer, "pace"));
    }

    // Normal matches make AI decisions at 30 Hz. The headless RL trainer uses
    // 15 Hz decisions to reduce repeated pathfinding/perception cost; core
    // movement, interactions, collisions, and timers retain their normal dt.
    this.aiAccumulator += dt;
    const aiDecisionInterval = this.config.rlTraining ? 1 / 15 : 1 / 30;
    if (this.aiAccumulator >= aiDecisionInterval) {
      const aiDt = this.aiAccumulator;
      this.aiAccumulator = 0;
      const t0 = performance.now();
      for (const s of this.survivors) {
        if (s.archetype) updateSurvivorAI(this, s, aiDt * this.recorderScale(s, "pace"));
      }
      updateKillerAI(this, this.killer, aiDt * this.recorderScale(this.killer, "pace"));
      const aiCost = performance.now() - t0;
      this.debug.aiMs = this.debug.aiMs * 0.9 + aiCost * 0.1;
      this.debug.aiMax = Math.max(this.debug.aiMax * 0.97, aiCost);
    }

    this.updateSurvivorActions(dt);
    this.updateHooks(dt);
    this.updateInfections(dt);
    this.updateKiller(dt);
    this.tryAIPickup();
    this.updateSporeStream(dt);
    this.resolveActorCollisions();
    this.updateTraps(dt);
    this.updateSkillChecks(dt);
    this.updateEscapes();
    this.updateParticles(dt);
    this.trails = this.trails.filter((trail) => trail.expiresAt > this.time);
    // Last line of defense against any future damage path that misses a guard.
    this.enforceRecorderInvincibility();
    this.checkEnd();

    // prune
    const t = this.time;
    if (this.alerts.length && t - this.alerts[0].t > 2.6) {
      this.alerts = this.alerts.filter((a) => t - a.t <= 2.6);
    }
    if (this.messages.length && t - this.messages[0].t > 4) {
      this.messages = this.messages.filter((m) => t - m.t <= 4);
    }
    if (this.clues.length > 0 && t - this.clues[0].t > 12) {
      this.clues = this.clues.filter((c) => t - c.t <= 12);
    }
    if (this.noiseEvents.length > 0 && t - this.noiseEvents[0].t > 10) {
      this.noiseEvents = this.noiseEvents.filter((n) => t - n.t <= 10);
    }
    // Stereo positional audio follows the locally controlled character.
    if (this.audio?.setListenerPosition) {
      const listener = this.mode === "killer" ? this.killer : (this.playerSurvivor || this.killer);
      if (listener) {
        this.audio.setListenerPosition(listener.x, listener.y);
        this.audio.updateFootsteps?.([this.killer,...this.survivors],listener,dt,this.time);
      }
    }
    // heartbeat audio for the survivor player
    if (this.mode === "survivor" && this.playerSurvivor && this.audio) {
      const ps = this.playerSurvivor;
      const k = this.killer;
      const d = I.dist(ps.x, ps.y, k.x, k.y);
      const intensity = this.hasStatusEffect(ps, "oblivious") ? 0 : Math.max(0, Math.min(1, 1 - d / 430));
      if (intensity > 0.05 && ps.status !== "escaped" && ps.status !== "sacrificed") {
        this.audio.heartbeat(intensity);
      }
    }
  }

  updateSkillChecks(dt) {
    I.updateSkillChecks(this, dt);
  }

  updateParticles(dt) {
    if (this.particles.length === 0) return;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
  }

  // ---------- player: survivor ----------
  updatePlayerSurvivor(dt) {
    const s = this.playerSurvivor;
    if (!s) return;
    const input = this.input;
    if (s.status === "hooked" || s.status === "carried" || s.status === "downed") input.runToggled = false;
    s.repairTargetId = null;
    s.healingTargetId = null;
    s.rescueTargetId = null;
    s.reviveTargetId = null;
    s.sabotageTargetId = null;
    s.totemTargetId = null;
    s.selfHealing = false;
    s.recovering = false;
    s.openingGateId = null;
    if (s.status === "escaped" || s.status === "sacrificed") {
      this.playerContext = null;
      return;
    }
    const primaryPressed = input.consumePressed("primary");
    const secondaryPressed = input.consumePressed("secondary");
    let interactPressed = primaryPressed || secondaryPressed;
    const interactHeld = input.isHeld("primary") || input.isHeld("secondary");
    const abilityPressed = input.consumePressed("ability");
    if (this.isPickupLocked(s)) {
      I.clearSurvivorWork(s);
      s.vx = 0; s.vy = 0;
      s.wasRunning = false;
      this.playerContext = { type: "pickup", hold: false, label: "Being picked up…" };
      return;
    }
    const survivorMods = this.playerMods;
    const perkActions = ["dead_hard", "clairvoyance", "wiretap"];
    const selected = perkActions.filter(id => input.consumePressed("perk_" + id));
    if (selected.length) this.activatePlayerPerk(s, selected[0]);
    else if (abilityPressed) {
      const equipped = perkActions.filter(id => this.playerPerkState(s, id).equipped);
      const ready = equipped.find(id => this.playerPerkState(s, id).ready);
      if (ready || equipped.length) this.activatePlayerPerk(s, ready || equipped[0]);
    }

    // skill check takes priority
    if (s.skillCheck && interactPressed) {
      const sc = s.skillCheck;
      const needle = (sc.elapsed / sc.duration) * Math.PI * 2;
      let diff = needle - sc.zoneStart;
      diff = ((diff % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const success = diff <= sc.zoneWidth;
      const bonus = success && sc.bonusZoneWidth > 0 && diff >= sc.bonusZoneStart && diff <= sc.bonusZoneStart + sc.bonusZoneWidth;
      I.resolveSkillCheck(this, s, success, bonus);
      if (this.audio) this.audio.click();
      interactPressed = false;
    }

    if (s.status === "hooked") {
      if (s.hookStage === 2 && s.hookTimer > 0) {
        if (primaryPressed) {
          s.struggleGrip = 2.2;
          this.audio.hookStruggle();
          this.spawnBurst(s.x, s.y, "#ef4444", 2);
        }
        if (secondaryPressed) this.attemptSelfUnhook(s);
        if (s.status !== "hooked") { this.playerContext = null; return; }
      }
      this.playerContext = {
        type: "struggle",
        hold: false,
        label: s.hookStage >= 2 ? `Space: struggle. E: self-unhook (${Math.min(3, s.selfUnhookAttempts || 0)}/3 used, 2% chance each).` : "First stage — wait for a teammate to unhook you.",
      };
      return;
    }
    if (s.status === "carried") {
      this.updateCarryEscape(s, dt, interactHeld);
      if (interactHeld) this.audio.hookStruggle();
      this.playerContext = { type: "wiggle", hold: true, label: "Hold to struggle free!" };
      return;
    }

    // pinned by a trap
    if (this.time < (s.pinnedUntil || 0)) {
      if (interactPressed) {
        s.pinnedUntil = Math.max(this.time, s.pinnedUntil - 0.35);
        this.audio.hookStruggle();
      }
      this.playerContext = { type: "pinned", hold: false, label: "Caught in a trap — tap to break free!" };
      return;
    }

    const move = input.getMove();
    const running = input.isHeld("run");

    if (s.inLockerId) {
      s.vx = 0;
      s.vy = 0;
    } else if (!s.vault) {
      let speed;
      if (s.status === "downed") speed = SURVIVOR_BASE.crawlSpeed * this.playerMods.crawlSpeed;
      else {
        speed = this.getSurvivorMovementSpeed(s, running);
        if (s.skillCheck) speed = 0;
      }
      if (s.status === "downed") speed = this.getSurvivorMovementSpeed(s, false);

      const moving = (move.x !== 0 || move.y !== 0) && speed > 0;
      if (this.playerMods.chaseHaste > 0 && running && moving && !s.wasRunning && !this.hasStatusEffect(s, "exhausted") && (s.status === "healthy" || s.status === "injured") && this.mode === "survivor" && this.time >= (s.chasePerkReadyAt || 0)) {
        s.hasteUntil = this.time + this.playerMods.chaseHasteTime;
        s.hasteMult = this.playerMods.chaseHaste;
        this.applyStatusEffect(s, "haste", this.playerMods.chaseHasteTime);
        this.applyStatusEffect(s, "exhausted", 40);
        s.chasePerkReadyAt = this.time + this.playerMods.chaseCooldown / this.recorderScale(s, "cooldown");
        this.pushMessage("Sprint Burst activated!");
      }
      s.wasRunning = moving && running;
      if (moving) {
        s.facing = Math.atan2(move.y, move.x);
        this.moveEntity(s, move.x * speed, move.y * speed, dt);
      } else {
        s.vx = 0;
        s.vy = 0;
      }
    }

    s.hatchInteracting = false;
    s.removingImplant = false;
    let ctx = this.getSurvivorContext(s);
    if (s.skillCheck && I.canWork(this,s)) {
      const sc = s.skillCheck;
      const target = sc.targetType === "heal" ? this.survivors.find(t => t.id === sc.targetId) : this.generators.find(g => g.id === sc.genId);
      if (target) ctx = { type: sc.targetType === "heal" ? (target === s ? "self_heal" : "heal") : "repair", hold:true, obj:target, label:"Complete the skill check" };
    }
    this.playerContext = ctx;
    if (ctx && !s.vault) {
      if (ctx.type === "locker_exit") {
        if (interactPressed) I.exitLocker(this, s, false);
      } else if (!s.inLockerId) {
        if (ctx.hold) {
          if (interactHeld) {
            switch (ctx.type) {
              case "repair":
                s.repairTargetId = ctx.obj.id;
                break;
              case "rescue":
                s.rescueTargetId = ctx.obj.id;
                break;
              case "revive":
                s.reviveTargetId = ctx.obj.id;
                break;
              case "sabotage":
                s.sabotageTargetId = ctx.obj.id;
                break;
              case "cleanse_totem":
                s.totemTargetId = ctx.obj.id;
                break;
              case "heal":
                s.healingTargetId = ctx.obj.id;
                break;
              case "gate":
                s.openingGateId = ctx.obj.id;
                break;
              case "self_recover":
                s.recovering = true;
                break;
              case "hatch":
                s.hatchInteracting = true;
                break;
              case "remove_implant":
                s.removingImplant = true;
                break;
              case "self_heal":
                if (move.x === 0 && move.y === 0) s.selfHealing = true;
                break;
              default:
                break;
            }
          }
        } else if (interactPressed) {
          switch (ctx.type) {
            case "pallet_drop":
              this.dropPallet(s, ctx.obj);
              break;
            case "vault_pallet":
              I.startVault(this, s, "pallet", ctx.obj);
              break;
            case "vault_window":
              I.startVault(this, s, "window", ctx.obj);
              break;
            case "locker_enter":
              I.enterLocker(this, s, ctx.obj);
              break;
            default:
              break;
          }
        }
      }
    }
  }

  canUseHatch(s, range = 48) {
    return !!s && ["healthy","injured","downed"].includes(s.status) &&
      !s.inLockerId && !s.vault && !this.isPickupLocked(s) && this.time >= (s.pinnedUntil || 0) &&
      !!this.hatch?.open && this.survivors.every(other => other === s || ["escaped","sacrificed"].includes(other.status)) &&
      I.dist(s.x,s.y,this.hatch.x,this.hatch.y) < range &&
      pathClear(this.map,s.x,s.y,this.hatch.x,this.hatch.y,{...this.getPathOpts(),radius:1});
  }

  getSurvivorContext(s) {
    if (s.inLockerId) return { type: "locker_exit", hold: false, label: "Leave locker" };
    if (s.status === "downed" && this.canUseHatch(s)) return { type: "hatch", hold: true, obj: this.hatch, label: "Hold to crawl through the hatch" };
    if (s.status === "downed") return { type: "self_recover", hold: true, label: (this.playerMods.noMither || this.playerMods.unbreakable) ? "Hold to recover yourself" : "Hold to recover (another survivor must revive you)" };
    if (s.hasImplant && s.status !== "hooked" && s.status !== "carried") {
      const box = this.removalBoxes.find((b) => I.dist(s.x, s.y, b.x, b.y) < 56 && !s.implantSearched.includes(b.id));
      if (box) return { type: "remove_implant", hold: true, obj: box, label: `Search station (${(s.implantSearched || []).length + 1}/${this.removalBoxes.length})` };
    }
    if (s.status !== "healthy" && s.status !== "injured") return null;
    if (this.canUseHatch(s)) return { type: "hatch", hold: true, obj: this.hatch, label: "Hold to escape through the hatch" };
    const time = this.time;

    // hooked ally
    let best = null;
    let bd = 48;
    for (const o of this.survivors) {
      if (o.id === s.id || o.status !== "hooked") continue;
      const d = I.dist(s.x, s.y, o.x, o.y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    if (best) return { type: "rescue", hold: true, obj: best, label: `Hold to rescue ${best.name}` };

    // Injured ally — prioritize cooperative healing before other nearby tasks.
    best = null;
    bd = 46;
    for (const o of this.survivors) {
      if (!I.canHealOther(this, s, o)) continue;
      const d = I.dist(s.x, s.y, o.x, o.y);
      if (d < bd) { bd = d; best = o; }
    }
    if (best) return { type: "heal", hold: true, obj: best, label: `Hold to heal ${best.name}` };

    // downed ally
    best = null;
    bd = 46;
    for (const o of this.survivors) {
      if (o.id === s.id || o.status !== "downed") continue;
      const d = I.dist(s.x, s.y, o.x, o.y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    if (best) return { type: "revive", hold: true, obj: best, label: `Hold to revive ${best.name}` };

    // Totem cleansing unlocks Clairvoyance and disables Hex effects.
    const nearbyTotem = this.totems.find((totem) => !totem.cleansed && I.dist(s.x, s.y, totem.x, totem.y) < 48);
    if (nearbyTotem) return { type: "cleanse_totem", hold: true, obj: nearbyTotem, label: nearbyTotem.hex ? "Hold to cleanse Hex Totem" : "Hold to cleanse Totem" };

    // Saboteur — sabotage a nearby available Hook without a Toolbox.
    const survivorMods = s.mods || (s.isPlayer ? this.playerMods : this.emptyMods);
    if (survivorMods.saboteur && time >= (s.saboteurReadyAt || 0)) {
      const hook = this.hooks.find((item) => !item.survivorId && time >= (item.sabotagedUntil || 0) && I.dist(s.x, s.y, item.x, item.y) < 48);
      if (hook) return { type: "sabotage", hold: true, obj: hook, label: "Hold to sabotage Hook" };
    }

    // generator
    best = null;
    bd = 48;
    for (const g of this.generators) {
      if (g.repaired || g.blockedPermanently || this.powerOn) continue;
      const d = I.dist(s.x, s.y, g.x, g.y);
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    if (best) {
      return {
        type: "repair",
        hold: true,
        obj: best,
        label: time < best.blockedUntil ? "Generator overheated — wait a moment" : "Hold to repair generator",
      };
    }

    // exit gate
    if (this.powerOn) {
      best = null;
      bd = 58;
      for (const g of this.gates) {
        const d = I.dist(s.x, s.y, g.x, g.y);
        if (d < bd) {
          bd = d;
          best = g;
        }
      }
      if (best) {
        return {
          type: "gate",
          hold: true,
          obj: best,
          label: best.open ? "Walk through the gate to escape" : time < (best.blockedUntil || 0) ? `Gate locked for ${Math.ceil(best.blockedUntil-time)}s` : "Hold to open the exit gate",
        };
      }
    }

    // standing pallet → drop
    best = null;
    bd = 50;
    for (const p of this.pallets) {
      if (p.state !== "up") continue;
      const d = I.dist(s.x, s.y, p.x, p.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (best) return { type: "pallet_drop", hold: false, obj: best, label: "Drop pallet" };

    // downed pallet → vault
    best = null;
    bd = 56;
    for (const p of this.pallets) {
      if (p.state !== "down" || time < p.cooldownUntil || !I.getVaultLanding(this,s,"pallet",p)) continue;
      const d = I.dist(s.x, s.y, p.x, p.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (best) return { type: "vault_pallet", hold: false, obj: best, label: "Vault pallet" };

    // window → vault
    best = null;
    bd = 50;
    for (const w of this.windows) {
      if(!I.getVaultLanding(this,s,"window",w)) continue;
      const d = I.dist(s.x, s.y, w.x, w.y);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
    if (best) return { type: "vault_window", hold: false, obj: best, label: "Vault window" };

    // locker
    best = null;
    bd = 48;
    for (const l of this.lockers) {
      if (l.occupantId) continue;
      const d = I.dist(s.x, s.y, l.x, l.y);
      if (d < bd) {
        bd = d;
        best = l;
      }
    }
    if (best) return { type: "locker_enter", hold: false, obj: best, label: "Hide in locker" };

    if (this.canSelfHeal(s)) return { type: "self_heal", hold: true, label: "Hold still to heal" };
    return null;
  }

  // ---------- player: killer ----------
  updatePlayerKiller(dt) {
    const k = this.killer;
    const input = this.input;
    const attackPressed = input.consumePressed("primary");
    const interactPressed = input.consumePressed("secondary");
    const abilityPressed = input.consumePressed("ability");
    const dropPressed = input.consumePressed("drop");
    const mobilityPressed = k.type === "stalker" && input.consumePressed("mobility");
    if (k.mods?.playWithFood && !this.config.simulationAI) {
      const obsession = this.survivors.find((survivor) => survivor.id === this.obsessionId);
      const visible = obsession && ["healthy", "injured"].includes(obsession.status) &&
        I.dist(k.x, k.y, obsession.x, obsession.y) <= 18 * 28 &&
        hasLOS(this.map, k.x, k.y, obsession.x, obsession.y);
      if (visible) {
        k.playWithFoodChaseTargetId = obsession.id;
        k.playWithFoodLastSeenAt = this.time;
      } else if (k.playWithFoodChaseTargetId === this.obsessionId && this.time - (k.playWithFoodLastSeenAt || 0) >= 8) {
        k.playWithFoodTokens = Math.min(3, (k.playWithFoodTokens || 0) + 1);
        k.playWithFoodChaseTargetId = null;
        k.playWithFoodLastSeenAt = 0;
        this.pushMessage("Play With Your Food — token gained.");
      }
    }
    if (dropPressed && k.carryingId) {
      I.dropCarried(this, k, "manual");
      this.playerContext = null;
      return;
    }

    if (k.status === "dormant" || k.status === "stunned" || k.status === "vaulting") {
      this.playerContext = null;
      return;
    }
    const busy = !!k.action || !!k.abilityState || !!k.vault;
    if (!busy) {
      const move = input.getMove();
      const speed =
        k.speed * (this.cheats.speedBoost ? 1.45 : 1) * (this.cheats.superSpeed ? 2.25 : 1) *
        (k.carryingId ? this.killerDef.carryingSpeedMult * (k.mods?.carrySpeedMult || 1) : 1) *
        (k.attack.phase === "windup" ? 0.82 : 1);
      if (move.x !== 0 || move.y !== 0) {
        k.facing = Math.atan2(move.y, move.x);
        this.moveEntity(k, move.x * speed, move.y * speed, dt);
      } else {
        k.vx = 0;
        k.vy = 0;
      }
    }

    const autoHitReady = input.autoHit && k.attack.phase === "ready" && k.attack.cooldown <= 0 && !k.carryingId && !busy && k.status === "idle";
    const hasAutoHitTarget = autoHitReady && this.survivors.some((s) => {
      if ((s.status !== "healthy" && s.status !== "injured") || s.inLockerId) return false;
      return hasLOS(this.map,k.x,k.y,s.x,s.y) && I.dist(k.x, k.y, s.x, s.y) <= this.killerDef.attackRange + s.radius + (this.cheats.longReach ? 28 : 16);
    });
    const wantsRush = k.type === "stalker" && (mobilityPressed || abilityPressed);
    if (wantsRush && !busy && k.status === "idle") {
      if (mobilityPressed) this.startLunge(k, { mobilityOnly: true });
      else this.useKillerAbility(k);
    } else {
      if ((attackPressed || hasAutoHitTarget) && k.attack.phase === "ready" && k.attack.cooldown <= 0 && !k.carryingId && !busy && k.status === "idle") this.startKillerAttack(k);
      if (abilityPressed && !busy && k.status === "idle" && k.abilityCooldown <= 0 && !k.carryingId) this.useKillerAbility(k);
    }

    const ctx = this.getKillerContext(k);
    this.playerContext = ctx;
    if (interactPressed && ctx && !busy && !k.abilityState && (k.status === "idle" || k.status === "carrying")) {
      switch (ctx.type) {
        case "hook":
          this.startKillerAction(k, "hook", { hookId: ctx.obj.id, survivorId: k.carryingId });
          break;
        case "drop":
          I.dropCarried(this, k, "manual");
          break;
        case "drink_pool":
          this.consumeCorruptedStation(k,ctx.obj);
          break;
        case "close_hatch":
          if (this.hatch?.open) this.startKillerAction(k, "close_hatch", { hatchId: this.hatch.id });
          break;
        case "pickup":
          this.startKillerAction(k, "pickup", { survivorId: ctx.obj.id });
          break;
        case "break_pallet":
          this.startKillerAction(k, "break_pallet", { palletId: ctx.obj.id });
          break;
        case "vault_window":
          I.startVault(this, k, "window", ctx.obj);
          break;
        case "kick_gen":
          this.startKillerAction(k, "kick_gen", { genId: ctx.obj.id });
          break;
        case "open_locker":
          this.startKillerAction(k, "open_locker", { lockerId: ctx.obj.id });
          break;
        default:
          break;
      }
    }
  }

  getKillerContext(k) {
    const time = this.time;
    if (!k.carryingId && this.killerType === "infector") {
      const pool = this.removalBoxes.find((box) => box.corrupted && I.dist(k.x, k.y, box.x, box.y) < 52);
      if (pool) return { type: "drink_pool", obj: pool, label: "Consume corrupted spores" };
    }
    if (this.canKillerAction(k,"close_hatch")) {
      return { type: "close_hatch", obj: this.hatch, label: "Close hatch" };
    }
    if (k.carryingId) {
      let best = null;
      let bd = 48;
      for (const h of this.hooks) {
        if (!this.canKillerAction(k,"hook",{hookId:h.id,survivorId:k.carryingId})) continue;
        const d = I.dist(k.x, k.y, h.x, h.y);
        if (d < bd) {
          bd = d;
          best = h;
        }
      }
      if (best) return { type: "hook", obj: best, label: "Hook survivor" };
      return { type: "drop", obj: null, label: "Drop survivor" };
    }
    let best = null;
    let bd = PICKUP_RANGE;
    for (const s of this.survivors) {
      if (!this.canKillerAction(k,"pickup",{survivorId:s.id})) continue;
      const d = I.dist(k.x, k.y, s.x, s.y);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    if (best) return { type: "pickup", obj: best, label: `Pick up ${best.name}` };

    best = null;
    bd = 50;
    for (const p of this.pallets) {
      if (p.state !== "down") continue;
      const d = I.dist(k.x, k.y, p.x, p.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (best) return { type: "break_pallet", obj: best, label: "Break pallet" };

    best = null;
    bd = 48;
    for (const w of this.windows) {
      if(!I.getVaultLanding(this,k,"window",w)) continue;
      const d = I.dist(k.x, k.y, w.x, w.y);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
    if (best) return { type: "vault_window", obj: best, label: "Vault window" };

    best = null;
    bd = 52;
    for (const g of this.generators) {
      if (!this.canKillerAction(k,"kick_gen",{genId:g.id})) continue;
      const d = I.dist(k.x, k.y, g.x, g.y);
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    if (best) return { type: "kick_gen", obj: best, label: best.kickLocked ? "Generator is still regressing" : best.regressionEvents >= 8 ? "Generator cannot be damaged again" : "Damage generator" };

    best = null;
    bd = 50;
    for (const l of this.lockers) {
      const d = I.dist(k.x, k.y, l.x, l.y);
      if (d < bd) {
        bd = d;
        best = l;
      }
    }
    if (best) return { type: "open_locker", obj: best, label: "Open locker" };
    return null;
  }

  // ---------- shared survivor action processing ----------
  updateSurvivorActions(dt) {
    for (const g of this.generators) g.repairingIds.length = 0;
    for (const g of this.gates) g.opening = false;

    for (const s of this.survivors) {
      if (this.isSurvivorInvincible(s) && ["downed", "carried", "hooked", "sacrificed"].includes(s.status)) {
        this.enforceRecorderInvincibility();
      }
      const actionDt = dt * this.recorderScale(s, "pace");
      originalEvent(this,s,"tick",{dt:actionDt});
      if (!s.repairTargetId) s.originalRepairId = null;
      if (s.status === "downed") {
        if (!s.bleedoutStarted) {
          const downedMods = s.isPlayer ? this.playerMods : (s.mods || this.emptyMods);
          s.bleedoutTimer = 90 * (downedMods.bleedoutDurationMult || 1);
          s.bleedoutStarted = true;
        }
        s.bleedoutTimer = Math.max(0, (s.bleedoutTimer ?? 90) - dt * this.recorderScale(s, "pace"));
        if (s.bleedoutTimer <= 0) {
          this.sacrificeSurvivor(s, this.killer);
          continue;
        }
      }
      if (s.status === "escaped" || s.status === "sacrificed" || s.status === "carried" || s.status === "hooked" || s.inLockerId || s.vault) {
        I.clearSurvivorWork(s);
        s.hatchProgress = 0;
        continue;
      }
      if (s.status === "downed") I.clearSurvivorWork(s, true);
      if (this.isPickupLocked(s) || this.time < (s.pinnedUntil || 0)) {
        I.clearSurvivorWork(s);
        s.hatchProgress = 0;
        s.vx = 0;
        s.vy = 0;
        continue;
      }
      const mods = s.mods || (s.isPlayer ? this.playerMods : this.emptyMods);
      const remainingSurvivors = this.survivors.filter((survivor) => !["escaped", "sacrificed"].includes(survivor.status));
      if (mods.lowProfile && remainingSurvivors.length === 1 && !s.lowProfileTriggered) {
        s.lowProfileTriggered = true;
        s.lowProfileUntil = this.time + 90;
      }
      const lowProfileActive = mods.lowProfile && this.time < (s.lowProfileUntil || 0);
      const movingForTrail = Math.hypot(s.vx || 0, s.vy || 0) > 8 || !!s.wasRunning;
      if (movingForTrail && this.time >= (s.nextScratchAt || 0)) {
        s.nextScratchAt = this.time + 0.22;
        if (!lowProfileActive && !originalFlag(this,s,"scratchHidden")) {
          this.trails.push({ type: "scratch", x: s.x, y: s.y, ownerId: s.id, t: this.time, expiresAt: this.time + 5 * originalFactor(this,s,"scratchLife") });
        }
      }
      if (s.status === "injured" && this.time >= (s.nextBloodAt || 0)) {
        s.nextBloodAt = this.time + 1.1;
        if (!lowProfileActive && !mods.noMither) {
          this.trails.push({ type: "blood", x: s.x, y: s.y, ownerId: s.id, t: this.time, expiresAt: this.time + 8 });
        }
      }
      if (s.status === "injured" && this.time >= (s.nextGruntAt || 0)) {
        s.nextGruntAt = this.time + 4.5;
        if (!lowProfileActive && !originalFlag(this,s,"gruntHidden")) this.noiseEvents.push({ type: "grunt", x: s.x, y: s.y, survivorId: s.id, strength: mods.noMither ? 0.25 : 1, t: this.time });
      }
      if (mods.spineChill && this.killer && this.time >= (s.spineChillReadyAt || 0) && this.time >= (s.spineChillUntil || 0)) {
        const gazeDistance = I.dist(s.x, s.y, this.killer.x, this.killer.y);
        let gazeDiff = Math.atan2(s.y - this.killer.y, s.x - this.killer.x) - this.killer.facing;
        while (gazeDiff > Math.PI) gazeDiff -= Math.PI * 2;
        while (gazeDiff < -Math.PI) gazeDiff += Math.PI * 2;
        if (gazeDistance <= 40 * 28 && Math.abs(gazeDiff) <= this.killerDef.visionHalfAngle && hasLOS(this.map, this.killer.x, this.killer.y, s.x, s.y)) {
          s.spineChillUntil = this.time + 12;
          s.spineChillReadyAt = this.time + 42;
          if (s.isPlayer) this.pushMessage("Spine Chill: the Killer is looking toward you. Vault speed increased.");
        }
      }
      const resilienceMultiplier = mods.resilience && s.status === "injured" ? 1.09 : 1;
      const afflictedCount = this.survivors.filter((survivor) => ["injured", "downed", "hooked"].includes(survivor.status)).length;
      const thanatophobiaFactor = this.killer.mods?.thanatophobia ? Math.max(0.88, 1 - 0.03 * afflictedCount) : 1;
      const wellMakeItMultiplier = mods.wellMakeIt && this.time < (s.wellMakeItUntil || 0) ? 2 : 1;
      const healingTarget = s.healingTargetId
        ? this.survivors.find((survivor) => survivor.id === s.healingTargetId)
        : (s.selfHealing ? s : null);
      if (mods.hyperfocus && healingTarget && (healingTarget === s ? this.canSelfHeal(s) :
        I.canHealOther(this, s, healingTarget) && I.dist(s.x,s.y,healingTarget.x,healingTarget.y) < 46) && !s.skillCheck && !s.ai?.pendingSkill) {
        const hyperfocusFrequency = 1 + (s.hyperfocusStacks || 0) * 0.04;
        s.healSkillTimer = (s.healSkillTimer ?? ((5 + Math.random() * 4) / hyperfocusFrequency)) - actionDt;
        if (s.healSkillTimer <= 0) {
          I.startHealingSkillCheck(this, s, healingTarget);
          s.healSkillTimer = (5 + Math.random() * 4) / hyperfocusFrequency;
        }
      } else if (!healingTarget) s.healSkillTimer = undefined;
      if (s.hasImplant && s.removingImplant) {
        const station = this.removalBoxes.find((b) => !s.implantSearched.includes(b.id) && I.dist(s.x, s.y, b.x, b.y) < 56);
        if (station && !s.implantSearched.includes(station.id)) {
          s.implantSearchProgress = (s.implantSearchProgress || 0) + actionDt / (5.2 * (this.killer.mods?.implantRemovalTimeMult || 1));
          s.removeProgress = s.implantSearchProgress;
          if (s.implantSearchProgress >= 1) {
            if (station.id === s.implantKeyBoxId) {
              station.corrupted = true;
              this.clearImplant(s);
              this.pushMessage("The Purification Station is now corrupted. The Infector can consume it.");
            }
            else {
              s.implantSearched.push(station.id);
              s.implantSearchProgress = 0;
              s.removeProgress = 0;
              s.removingImplant = false;
              this.pushMessage("No component here. Try another removal station.");
            }
          }
        } else { s.implantSearchProgress = 0; s.removeProgress = 0; }
      } else if (s.hasImplant) { s.implantSearchProgress = 0; s.removeProgress = 0; }
      if (s.hatchInteracting && this.canUseHatch(s,54)) {
        s.hatchProgress = (s.hatchProgress || 0) + (actionDt * (this.isRecorderActor(s) ? this.recorderScale(s, "hatch") : 1)) / 2.5;
        if (s.hatchProgress >= 1) {
          I.clearSurvivorWork(s);
          s.status = "escaped"; s.escapedAt = this.time; s.hatchProgress = 0; s.hatchInteracting = false;
          this.audio.escape(); this.spawnBurst(s.x, s.y, "#86efac", 14); this.pushMessage(`${s.isPlayer ? "You escaped through" : s.name + " escaped through"} the hatch!`);
          continue;
        }
      } else if (s.hatchProgress > 0) s.hatchProgress = Math.max(0, s.hatchProgress - dt * 0.7);

      // REPAIR — validate and register
      if (s.repairTargetId) {
        const gen = this.generators.find((g) => g.id === s.repairTargetId);
        const valid =
          gen &&
          !gen.repaired && !gen.blockedPermanently && !this.powerOn &&
          I.dist(s.x, s.y, gen.x, gen.y) < 52 &&
          (s.status === "healthy" || s.status === "injured") &&
          this.time >= gen.blockedUntil &&
          this.time >= (s.repairBlockedUntil || 0);
        if (valid) {
          gen.repairingIds.push(s.id);
          gen.regressing = false;
          if (s.originalRepairId !== gen.id) {
            s.originalRepairId = gen.id;
            originalEvent(this,s,"repair_start",{gen});
            originalEvent(this,this.killer,"repair_start",{gen,survivor:s});
          }
        } else {
          s.repairTargetId = null;
          s.originalRepairId = null;
        }
      }

      // RESCUE
      if (s.rescueTargetId) {
        const t = this.survivors.find((o) => o.id === s.rescueTargetId);
        if (t && t.status === "hooked" && I.dist(s.x, s.y, t.x, t.y) < 54) {
          t.rescueProgress += (actionDt / SURVIVOR_BASE.rescueTime) * (mods.rescueSpeed || 1) * (mods.allActionSpeed || 1) * resilienceMultiplier * (s.hasImplant ? 0.5 * (this.killer.mods?.implantActionMult || 1) : 1);
          if (t.rescueProgress >= 1) {
            t.rescueProgress = 0;
            I.rescueSurvivor(this, s, t);
            s.rescueTargetId = null;
          }
        } else s.rescueTargetId = null;
      }

      // TOTEM CLEANSING
      if (s.totemTargetId) {
        const totem = this.totems.find((item) => item.id === s.totemTargetId);
        if (totem && !totem.cleansed && I.dist(s.x, s.y, totem.x, totem.y) < 50) {
          totem.cleanseProgress = (totem.cleanseProgress || 0) + actionDt / 8.5;
          if (totem.cleanseProgress >= 1) {
            this.cleanseTotem(totem, s);
            s.totemTargetId = null;
          }
        } else {
          if (totem) totem.cleanseProgress = 0;
          s.totemTargetId = null;
        }
      }

      // SABOTEUR
      if (s.sabotageTargetId) {
        const hook = this.hooks.find((item) => item.id === s.sabotageTargetId);
        if (hook && !hook.survivorId && this.time >= (hook.sabotagedUntil || 0) && I.dist(s.x, s.y, hook.x, hook.y) < 50) {
          hook.sabotageProgress = (hook.sabotageProgress || 0) + actionDt / (3.5 / 1.5);
          if (hook.sabotageProgress >= 1) {
            hook.sabotageProgress = 0;
            hook.sabotagedUntil = this.time + 30;
            s.saboteurReadyAt = this.time + 90;
            s.sabotageTargetId = null;
            s.stats.abilityUses++;
            this.pushMessage("Hook sabotaged — unavailable for 30 seconds.");
          }
        } else {
          if (hook) hook.sabotageProgress = 0;
          s.sabotageTargetId = null;
        }
      }

      // REVIVE
      if (s.reviveTargetId) {
        const t = this.survivors.find((o) => o.id === s.reviveTargetId);
        if (t && t.status === "downed" && I.dist(s.x, s.y, t.x, t.y) < 48) {
          t.reviveProgress += (actionDt / SURVIVOR_BASE.reviveTime) * (mods.reviveSpeed || 1) * (mods.allActionSpeed || 1) * resilienceMultiplier * (s.hasImplant ? 0.5 * (this.killer.mods?.implantActionMult || 1) : 1);
          if (t.reviveProgress >= 1) {
            t.reviveProgress = 0;
            t.status = "injured";
            t.bleedoutStarted = false;
            t.bleedoutTimer = 90;
            t.perkHitCount = 0;
            t.recoverProgress = 0;
            t.pinnedUntil = 0;
            s.stats.healed++;
            if (mods.buckleUp) {
              t.hasteUntil = this.time + 5;
              t.hasteMult = 1.5;
              this.applyStatusEffect(t, "haste", 5);
            }
            originalEvent(this,s,"revive",{target:t});
            this.pushMessage(`${s.isPlayer ? "You" : s.name} revived ${t.isPlayer ? "you" : t.name}`);
            this.spawnBurst(t.x, t.y, "#22c55e", 6);
            s.reviveTargetId = null;
          }
        } else s.reviveTargetId = null;
      }

      // HEAL OTHER
      if (s.healingTargetId) {
        const t = this.survivors.find((o) => o.id === s.healingTargetId);
        if (I.canHealOther(this, s, t) && I.dist(s.x, s.y, t.x, t.y) < 46) {
          const medkitActive = s.itemId === "medkit" && (s.itemCharges || 0) > 0;
          t.healProgress += (actionDt / SURVIVOR_BASE.healTime) * (mods.healSpeed || 1) * (mods.allActionSpeed || 1) * resilienceMultiplier * thanatophobiaFactor * wellMakeItMultiplier * (medkitActive ? 1.5 : 1) * (s.hasImplant ? 0.5 * (this.killer.mods?.implantActionMult || 1) : 1) * (this.hasStatusEffect(t, "mangled") ? 0.75 : 1) * originalFactor(this,s,"heal",{target:t}) * originalFactor(this,this.killer,"healPressure",{survivor:s});
          if (medkitActive) {
            const nearbyStreetwise = this.survivors.some((ally) => ally !== s && ally.status !== "escaped" && ally.status !== "sacrificed" && (ally.mods?.streetwise || (ally.isPlayer && this.playerMods.streetwise)) && I.dist(ally.x, ally.y, s.x, s.y) <= 8 * 28);
            const streetwiseFactor = mods.streetwise || nearbyStreetwise ? 0.75 : 1;
            const overwhelmingFactor = this.killer.mods?.overwhelming && I.dist(this.killer.x, this.killer.y, s.x, s.y) <= 32 * 28 ? 2 : 1;
            s.itemCharges = Math.max(0, s.itemCharges - actionDt * streetwiseFactor * overwhelmingFactor);
          }
          if (t.healProgress >= 1) {
            t.healProgress = 0;
            t.status = "healthy";
            t.perkHitCount = 0;
            t.selfHealing = false;
            if (mods.secondWind) s.secondWindArmed = true;
            if (mods.enduranceOnAltruisticHeal) {
              s.enduranceUntil = Math.max(s.enduranceUntil || 0, this.time + 10);
              s.enduranceAvailable = true;
            }
            const targetMods = I.getMods(this, t);
            if ((mods.bloodPact && t.id === this.obsessionId) || (targetMods.bloodPact && s.id === this.obsessionId)) {
              s.bloodPactHasteActive = true;
              t.bloodPactHasteActive = true;
            }
            s.stats.healed++;
            originalEvent(this,s,"heal",{target:t});
            originalEvent(this,this.killer,"heal_other",{survivor:s,target:t});
            this.pushMessage(`${s.isPlayer ? "You" : s.name} healed ${t.isPlayer ? "you" : t.name}`);
            this.spawnBurst(t.x, t.y, "#22c55e", 6);
            s.healingTargetId = null;
          }
        } else s.healingTargetId = null;
      }

      // SELF HEAL
      if (s.selfHealing && !this.canSelfHeal(s)) s.selfHealing = false;
      if (s.selfHealing && this.canSelfHeal(s)) {
        const medkitActive = s.itemId === "medkit" && (s.itemCharges || 0) > 0;
        s.healProgress += (actionDt / SURVIVOR_BASE.selfHealTime) * (mods.selfHealSpeed || 1) * (mods.allActionSpeed || 1) * resilienceMultiplier * thanatophobiaFactor * (medkitActive ? 1.5 : 1) * (s.hasImplant ? 0.5 * (this.killer.mods?.implantActionMult || 1) : 1) * (this.hasStatusEffect(s, "mangled") ? 0.75 : 1) * originalFactor(this,s,"selfHeal") * originalFactor(this,this.killer,"healPressure",{survivor:s});
        if (medkitActive) {
          const nearbyStreetwise = this.survivors.some((ally) => ally !== s && ally.status !== "escaped" && ally.status !== "sacrificed" && (ally.mods?.streetwise || (ally.isPlayer && this.playerMods.streetwise)) && I.dist(ally.x, ally.y, s.x, s.y) <= 8 * 28);
          const streetwiseFactor = mods.streetwise || nearbyStreetwise ? 0.75 : 1;
          const overwhelmingFactor = this.killer.mods?.overwhelming && I.dist(this.killer.x, this.killer.y, s.x, s.y) <= 32 * 28 ? 2 : 1;
          s.itemCharges = Math.max(0, s.itemCharges - actionDt * streetwiseFactor * overwhelmingFactor);
        }
        if (s.healProgress >= 1) {
          s.healProgress = 0;
          s.status = "healthy";
          s.perkHitCount = 0;
          s.selfHealing = false;
          s.stats.healed++;
          this.pushMessage(`${s.isPlayer ? "You" : s.name} healed up`);
          this.spawnBurst(s.x, s.y, "#22c55e", 6);
        }
      }

      // SELF RECOVER
      if (s.recovering && s.status === "downed") {
        const canUnbreakable = !!mods.unbreakable && !s.unbreakableUsed;
        const canNoMither = !!mods.noMither;
        const canSelfRecover = canUnbreakable || canNoMither;
        s.recoverProgress = Math.min(canSelfRecover ? 1 : 0.95, s.recoverProgress + (actionDt / SURVIVOR_BASE.selfRecoverTime) * (mods.selfRecoverSpeed || 1) * (mods.allActionSpeed || 1) * originalFactor(this,s,"recover"));
        if (canSelfRecover && s.recoverProgress >= 1) {
          s.status = "injured";
          s.recoverProgress = 0;
          if (canUnbreakable) {
            s.unbreakableUsed = true;
          }
          s.bleedoutStarted = false;
          this.spawnBurst(s.x, s.y, "#86efac", 8);
          this.pushMessage("Recovered with " + (canUnbreakable ? "Unbreakable" : "No Mither") + "!");
        }
      }

      // EXIT GATE OPENING
      const requestedGate = this.powerOn && this.gates.find(g => g.id === s.openingGateId && !g.open && I.dist(s.x,s.y,g.x,g.y) < 68);
      if (requestedGate && I.canWork(this,s) && this.killer.mods?.noWayOut && !this.killer.noWayOutTriggered) {
        this.killer.noWayOutTriggered = true;
        const blockDuration = Math.min(60, 12 + 12 * (this.killer.noWayOutTokens || 0));
        for (const gate of this.gates) gate.blockedUntil = this.time + blockDuration;
        this.pushMessage("No Way Out: the Exit Gates are blocked!");
      }
      if (s.openingGateId && this.powerOn) {
        const g = this.gates.find((gg) => gg.id === s.openingGateId);
        if (g && !g.open && I.dist(s.x, s.y, g.x, g.y) < 68 && (s.status === "healthy" || s.status === "injured") && this.time >= (g.blockedUntil || 0)) {
          const livingSurvivors = this.survivors.filter((survivor) => !["escaped", "sacrificed"].includes(survivor.status)).length;
          const wakeUpSpeed = mods.wakeUp ? 1.1 + 0.2 * Math.max(0, livingSurvivors - 1) : 1;
          g.progress += (actionDt * (this.isRecorderActor(s) ? this.recorderScale(s, "gate") : 1)) / (SURVIVOR_BASE.gateOpenTime * (this.killer.mods?.gateSlow || 1)) * (mods.gateSpeed || 1) * wakeUpSpeed * (mods.allActionSpeed || 1) * resilienceMultiplier * (s.hasImplant ? 0.5 * (this.killer.mods?.implantActionMult || 1) : 1) * originalFactor(this,s,"gate",{gate:g}) * originalFactor(this,this.killer,"gatePressure",{gate:g});
          g.opening = true;
          if (!g.nextNoiseAt || this.time >= g.nextNoiseAt) {
            g.nextNoiseAt = this.time + 2.4;
            this.noiseEvents.push({ x: g.x, y: g.y, type: "gate_opening", t: this.time, gateId: g.id });
            this.audio.gateOpeningAt?.(g.x, g.y);
          }
          if (g.progress >= 1) {
            g.progress = 1;
            g.open = true;
            g.visualOpenedAt = this.time;
            if (this.endgameCollapse && !this.endgameCollapse.firstGateOpened) {
              this.endgameCollapse.firstGateOpened = true;
              // One bounded extension only; reopening or the second gate cannot reset the clock.
              this.endgameCollapse.remaining = Math.max(this.endgameCollapse.remaining, 45);
            }
            g.opening = false;
            originalEvent(this,this.killer,"gate_open",{gate:g,survivor:s});
            this._opts = null;
            if (this.audio.gateOpenedAt) this.audio.gateOpenedAt(g.x, g.y);
            else this.audio.escape();
            this.pushMessage(`${g.side === "left" ? "West" : "East"} gate opened!`);
            this.spawnBurst(g.x, g.y, "#22c55e", 10);
            I.addClue(this, g.x, g.y, "gate");
            this.alertKillerTo(g.x, g.y, "gate");
          }
        }
      }
    }

    for (const gate of this.gates) {
      if (!gate.open && !this.survivors.some((sv) => sv.openingGateId === gate.id)) {
        gate.opening = false;
        gate.nextNoiseAt = 0;
      }
    }
    // decay interrupted rescue/revive progress
    for (const t of this.survivors) {
      if (t.status === "hooked") {
        const beingRescued = this.survivors.some((o) => o.id !== t.id && o.rescueTargetId === t.id);
        if (!beingRescued) t.rescueProgress = Math.max(0, t.rescueProgress - dt * 2.5);
      } else {
        t.rescueProgress = 0;
      }
      if (t.status === "downed") {
        const beingRevived = this.survivors.some((o) => o.id !== t.id && o.reviveTargetId === t.id);
        if (!beingRevived) t.reviveProgress = Math.max(0, t.reviveProgress - dt * 2);
      } else {
        t.reviveProgress = 0;
      }
      if (t.status !== "injured") t.healProgress = 0;
    }

    // generator progress
    const afflictedCount = this.survivors.filter((survivor) => ["injured", "downed", "hooked"].includes(survivor.status)).length;
    const thanatophobiaRepairFactor = this.killer.mods?.thanatophobia ? Math.max(0.88, 1 - 0.03 * afflictedCount) : 1;
    for (const gen of this.generators) {
      if (gen.repaired || gen.blockedPermanently || this.powerOn) continue;
      const n = gen.repairingIds.length;
      if (n > 0) {
        const mult = I.genRepairMultiplier(n);
        let rate = 0;
        for (const id of gen.repairingIds) {
          const sv = this.survivors.find((x) => x.id === id);
          const mods = sv?.mods || (sv?.isPlayer ? this.playerMods : this.emptyMods);
          const perkIds = sv?.isPlayer ? (this.config.perks || []) : (sv?.perkIds || []);
          const resilienceFactor = mods.resilience && sv?.status === "injured" ? 1.09 : 1;
          const implantAction = sv?.hasImplant ? ((this.killerDef.implant?.actionSpeedMult || 0.5) * (this.killer.mods?.implantActionMult || 1)) : 1;
          const itemActive = sv?.itemId === "toolbox" && (sv.itemCharges || 0) > 0;
          let itemSpeed = 1;
          const baseContribution = SURVIVOR_BASE.repairRate * mult * mods.repairSpeed * resilienceFactor * thanatophobiaRepairFactor * (mods.allActionSpeed || 1) * implantAction * this.recorderScale(sv, "pace") * (this.isRecorderActor(sv) ? this.recorderScale(sv, "generator") : 1) * originalFactor(this,sv,"repair",{gen}) * originalFactor(this,this.killer,"repairPressure",{gen,survivor:sv});
          if (itemActive) {
            const nearbyStreetwise = this.survivors.some((ally) => ally !== sv && ally.status !== "escaped" && ally.status !== "sacrificed" && (ally.mods?.streetwise || (ally.isPlayer && this.playerMods.streetwise)) && I.dist(ally.x, ally.y, sv.x, sv.y) <= 8 * 28);
            const ownStreetwise = !!mods.streetwise;
            const streetwiseFactor = ownStreetwise || nearbyStreetwise ? 0.75 : 1;
            const overwhelmingFactor = this.killer.mods?.overwhelming && I.dist(this.killer.x, this.killer.y, sv.x, sv.y) <= 32 * 28 ? 2 : 1;
            const chargeCost = dt * streetwiseFactor * overwhelmingFactor * originalFactor(this,sv,"toolboxCost");
            itemSpeed = 1 + 0.30 * Math.min(1, sv.itemCharges / Math.max(chargeCost, Number.EPSILON));
            sv.itemCharges = Math.max(0, sv.itemCharges - chargeCost);
          }
          const contribution = baseContribution * itemSpeed;
          rate += contribution;
          if (mods.wiretap) sv.wiretapRepairCharge = Math.min(50, (sv.wiretapRepairCharge || 0) + contribution * dt);
        }
        if (this.cheats.fastGens && this.mode === "survivor") rate *= 4;
        gen.progress = Math.min(100, gen.progress + rate * dt);
        if (gen.kickLocked && gen.kickRepairUnlockProgress != null && gen.progress >= gen.kickRepairUnlockProgress) {
          gen.kickLocked = false;
          gen.kickUnlockProgress = null;
          gen.kickRepairUnlockProgress = null;
        }
        if (this.killer.mods?.mercilessStorm && gen.progress >= 90 && !gen.mercilessStormTriggered) {
          gen.mercilessStormTriggered = true;
          gen.mercilessStormActive = true;
          for (const id of gen.repairingIds) {
            const survivor = this.survivors.find((item) => item.id === id);
            if (survivor) survivor.skillTimer = Math.min(survivor.skillTimer || 0.5, 0.5);
          }
        }
        gen.regressing = false;
        if (!gen.nextRepairNoiseAt || this.time >= gen.nextRepairNoiseAt) {
          gen.nextRepairNoiseAt = this.time + 2.4;
          this.noiseEvents.push({ x: gen.x, y: gen.y, type: "repair", t: this.time, genId: gen.id });
        }
        gen.power = Math.min(1, gen.power + dt * 2.5);

        // skill checks
        for (const id of gen.repairingIds) {
          const sv = this.survivors.find((x) => x.id === id);
          if (!sv) continue;
          if (sv.skillCheck || (sv.ai && sv.ai.pendingSkill)) continue;
          sv.skillTimer -= dt;
          if (sv.skillTimer <= 0) I.startSkillCheck(this, sv, gen);
        }

        if (gen.progress >= 100) {
          gen.progress = 100;
          gen.repaired = true;
          gen.regressing = false;
          for (const id of gen.repairingIds) {
            const sv = this.survivors.find((x) => x.id === id);
            if (sv) { sv.stats.repaired++; originalEvent(this,sv,"gen_complete",{gen}); }
          }
          gen.repairingIds.length = 0;
          this.gensDone++;
          originalEvent(this,this.killer,"gen_complete",{gen});
          if (this.killer.mods?.fireUp) this.killer.fireUpStacks = Math.min(5, (this.killer.fireUpStacks || 0) + 1);
          if (this.killer.mods?.rancor) {
            for (const survivor of this.survivors) survivor.rancorAuraUntil = this.time + 3;
            const obsession = this.survivors.find((survivor) => survivor.id === this.obsessionId);
            if (obsession) obsession.rancorKillerAuraUntil = this.time + 3;
          }
          if (this.killer.mods?.deadlockDuration > 0) {
            const blockedTarget = this.generators.filter((candidate) => !candidate.repaired && candidate.id !== gen.id).sort((a, b) => b.progress - a.progress)[0];
            if (blockedTarget) blockedTarget.blockedUntil = Math.max(blockedTarget.blockedUntil || 0, this.time + this.killer.mods.deadlockDuration);
          }
          this.audio.genComplete();
          this.pushMessage(`Generator repaired (${this.gensDone}/5 required)`);
          I.addClue(this, gen.x, gen.y, "gen_complete");
          this.alertKillerTo(gen.x, gen.y, "gen_complete");
          this.spawnBurst(gen.x, gen.y, "#22c55e", 12);
          for (const sv of this.survivors) {
            if (sv.repairTargetId === gen.id) sv.repairTargetId = null;
          }
          if (this.gensDone >= 5 && !this.powerOn) {
            this.powerExitGates();
          }
        }
      } else if (gen.progress > 0) {
        let reg = 0;
        if (gen.regressing) reg += 0.55;
        const km = this.killer.mods || this.emptyMods;
        if (km.passiveRegression) reg += km.passiveRegression;
        if (km.hexRuin && this.isHexActive("ruin")) reg += 0.275;
        reg += originalRegression(this,gen);
        if (reg > 0) {
          gen.progress = Math.max(0, gen.progress - reg * dt);
          if (gen.kickLocked && gen.kickUnlockProgress !== null && gen.progress <= gen.kickUnlockProgress + 0.0001) {
            gen.kickLocked = false;
            gen.kickUnlockProgress = null;
            gen.kickRepairUnlockProgress = null;
          }
          if (gen.progress <= 0) gen.regressing = false;
        }
      }
    }
    for (const survivor of this.survivors) {
      const repairing = this.generators.some((gen) => gen.repairingIds.includes(survivor.id));
      const healing = !!survivor.healingTargetId || !!survivor.selfHealing;
      if (!repairing && !healing) survivor.hyperfocusStacks = 0;
    }
  }

  powerExitGates() {
    if (this.powerOn) return;
    this.powerOn = true;
    this.gatesPoweredAt=this.time;
    if (this.killer.mods?.noed) {
      const dullTotem = this.totems.find((totem) => !totem.cleansed && !totem.hex);
      if (dullTotem) {
        dullTotem.hex = true;
        dullTotem.hexType = "noed";
        this.killer.noedActive = true;
        for (const survivor of this.survivors) survivor.statusEffects.exposed = Infinity;
        this.pushMessage("Hex: No One Escapes Death has activated!");
      }
    }
    if (this.killer.mods?.endgameExposed) {
      for (const survivor of this.survivors) survivor.statusEffects.exposed = Infinity;
    }
    if (this.killer.mods?.rancor) {
      const obsession = this.survivors.find((survivor) => survivor.id === this.obsessionId);
      if (obsession) obsession.statusEffects.exposed = Infinity;
    }
    if (!this.endgameCollapse) this.endgameCollapse = { remaining: 120, duration: 120 };
    for (const survivor of this.survivors) this.activateAdrenaline(survivor);
    for (const g of this.gates) g.powered = true;
    originalEvent(this,this.killer,"power");
    for (const gen of this.generators) {
      if (!gen.repaired) {
        gen.blockedPermanently = true;
        gen.blockedUntil = Infinity;
        gen.repairingIds.length = 0;
        gen.regressing = false;
      }
    }
    this.audio?.gatePowered();
    this.pushMessage("The exit gates are powered!");
    this.showPlayerFeedback("Exit gates powered", "success");
    this._opts = null;
  }

  updateHooks(dt) {
    for (const s of this.survivors) {
      if (this.isSurvivorInvincible(s) || s.status !== "hooked") continue;
      if (this.cheats.noHookTimer) continue;
      if (s.hookStage >= 3) continue;
      originalEvent(this,s,"hook_tick");
      let drain = 1;
      if (s.hookStage >= 2) {
        // AI maintains the same grip that a human refreshes with the struggle action.
        if (!s.isPlayer || this.config.simulationAI) s.struggleGrip = 2.2;
        s.struggleGrip = Math.max(0, (s.struggleGrip || 0) - dt);
        drain = s.struggleGrip > 0 ? 1 : 3.5;
      }
      s.hookTimer -= drain * dt;
      if (s.hookTimer <= 0) {
        if (s.hookStage === 1) {
          s.hookStage = 2;
          s.hookTimer = SURVIVOR_BASE.hookStage2;
          s.struggleGrip = 2.2;
          s.selfUnhookAttempted = false;
          this.pushMessage(`${s.isPlayer ? "You enter" : s.name + " enters"} the struggle stage!`);
          this.audio.hook();
        } else {
          this.sacrificeSurvivor(s, this.killer);
        }
      }
    }
  }

  updateKiller(dt) {
    const k = this.killer;
    if (this.isRecorderActor(k)) dt *= this.recorderScale(k, "pace");
    if (k.status === "dormant") { k.vx = 0; k.vy = 0; return; }
    const atk = k.attack;
    const mods = k.mods || this.emptyMods;

    // stun
    if (k.status === "stunned") {
      k.stunTimer -= dt;
      k.vx = 0;
      k.vy = 0;
      if (k.stunTimer <= 0) {
        k.status = k.carryingId ? "carrying" : "idle";
        k.stunTimer = 0;
      }
    }

    if (atk.cooldown > 0) atk.cooldown = this.cheats.noCooldowns ? 0 : Math.max(0, atk.cooldown - dt * this.recorderScale(k, "cooldown"));

    if (k.type === "stalker") this.updateRushRecharge(k, dt * this.recorderScale(k, "cooldown") * this.recorderScale(k, "recharge"));
    else if (k.abilityCooldown > 0) k.abilityCooldown = this.cheats.noCooldowns ? 0 : Math.max(0, k.abilityCooldown - dt * this.recorderScale(k, "cooldown") * this.recorderScale(k, "recharge"));

    // attack windup / recover
    if (atk.phase === "windup") {
      atk.timer -= dt;
      k.facing = Math.atan2(atk.dirY, atk.dirX);
      if (atk.timer <= 0) {
        let hit = false;
        let hitTarget = null;
        const arc = this.killerDef.attackArc + (this.cheats.longReach ? 0.28 : 0.12);
        for (const s of this.survivors) {
          if (s.status !== "healthy" && s.status !== "injured") continue;
          if (s.inLockerId) continue;
          const dx = s.x - k.x;
          const dy = s.y - k.y;
          const d = Math.hypot(dx, dy);
          const effectiveReach = this.killerDef.attackRange + s.radius + (this.cheats.longReach ? 28 : 16);
          if (d > effectiveReach || !hasLOS(this.map, k.x, k.y, s.x, s.y)) continue;
          let diff = Math.atan2(dy, dx) - Math.atan2(atk.dirY, atk.dirX);
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const targetAngularAllowance = d > 0 ? Math.asin(Math.min(1, (s.radius + (this.cheats.longReach ? 28 : 16)) / d)) : Math.PI;
          if (Math.abs(diff) > arc / 2 + targetAngularAllowance) continue;
          if (I.applyHit(this, k, s, true)) {
            hit = true;
            hitTarget = s;
            if (k.ai) {
              k.ai.chaseTime = 0;
              k.ai.lastHitAt = this.time;
            }
            break;
          }
        }
        atk.phase = "recover";
        atk.recoveryKind = hit ? "hit" : "miss";
        const saveBestRecovery = Math.max(0.6, 1 - 0.05 * Math.min(8, k.perkStacks?.save_best || 0));
        atk.recoveryDuration = this.cheats.noCooldowns ? 0.08 : (hit ? 2.7 * (mods.attackRecoveryHit || 1) * saveBestRecovery : 1.5 * (mods.attackRecoveryMiss || 1)) * (mods.attackCooldown || 1);
        atk.recoveryMinSpeed = hit ? 0.125 : 0.25;
        atk.timer = atk.recoveryDuration;
        atk.cooldown = atk.timer;
      }
    } else if (atk.phase === "recover") {
      atk.timer -= dt;
      if (atk.timer <= 0) {
        atk.phase = "ready";
        atk.timer = 0;
        atk.cooldown = 0;
      }
    }

    // lunge ability
    if (k.abilityState && k.abilityState.type === "lunge") {
      const ab = this.killerDef.ability;
      const st = k.abilityState;
      if (st.phase === "windup") {
        st.windup -= dt;
        k.vx = 0; k.vy = 0;
        if (st.windup <= 0) st.phase = "dash";
        return;
      }
      dt = Math.min(dt, Math.max(0, st.timer));
      const angle = Math.atan2(st.dirY, st.dirX);
      let desired = angle;
      if (k.isPlayer && !this.config.simulationAI) {
        const move = this.input.getMove?.();
        if (move && Math.hypot(move.x, move.y) > 0.2) desired = Math.atan2(move.y, move.x);
      } else if (st.targetId) {
        const target = this.survivors.find(s => s.id === st.targetId && ["healthy", "injured"].includes(s.status) && !s.inLockerId);
        if (target && hasLOS(this.map, k.x, k.y, target.x, target.y)) desired = Math.atan2(target.y - k.y, target.x - k.x);
      }
      const wrap = v => Math.atan2(Math.sin(v), Math.cos(v));
      const limit = (v, cap) => Math.max(-cap, Math.min(cap, v));
      const next = st.startAngle + limit(wrap(angle + limit(wrap(desired - angle), ab.turnRate * dt) - st.startAngle), ab.maxTurn);
      st.dirX = Math.cos(next); st.dirY = Math.sin(next);
      k.facing = next;
      st.timer -= dt;
      const oldX = k.x, oldY = k.y;
      const speed = k.speed * ab.speedMult * (mods.abilitySpeedMult || 1);
      this.moveEntity(k, st.dirX * speed, st.dirY * speed, dt);
      if ((k.x - oldX) * st.dirX + (k.y - oldY) * st.dirY < speed * dt * 0.35) st.timer = 0;
      if (!st.mobilityOnly) for (const s of [...this.survivors].sort((a,b) => I.dist(k.x,k.y,a.x,a.y) - I.dist(k.x,k.y,b.x,b.y))) {
        if (st.hitSet.has(s.id)) continue;
        if ((s.x - k.x) * st.dirX + (s.y - k.y) * st.dirY < -s.radius) continue;
        if (s.status !== "healthy" && s.status !== "injured") continue;
        if (s.inLockerId) continue;
        if (I.dist(k.x, k.y, s.x, s.y) < (ab.hitRange + 8) * (mods.abilityRangeMult || 1) + s.radius && pathClear(this.map, k.x, k.y, s.x, s.y, {...this.getPathOpts(),radius:1})) {
          st.hitSet.add(s.id);
          if (I.applyHit(this, k, s, true)) {
            st.didHit = true;
            if (k.ai) {
              k.ai.chaseTime = 0;
              k.ai.lastHitAt = this.time;
            }
          }
          st.timer = 0;
          break;
        }
      }
      if (st.timer <= 0) {
        k.abilityState = null;
        k.vx = 0;
        k.vy = 0;
        k.attack.phase = "recover";
        if (!st.mobilityOnly) {
          if (st.didHit) k.stats.rushHits = (k.stats.rushHits || 0) + 1;
          else k.stats.rushMisses = (k.stats.rushMisses || 0) + 1;
        }
        k.attack.recoveryKind = st.mobilityOnly ? "mobility" : st.didHit ? "hit" : "miss";
        k.attack.recoveryDuration = this.cheats.noCooldowns ? 0.08 : st.mobilityOnly ? ab.mobilityRecovery : (st.didHit ? 2.7 : 1.5) * (mods.attackCooldown || 1);
        k.attack.recoveryMinSpeed = st.didHit ? 0.125 : 0.25;
        if (st.mobilityOnly) k.attack.recoveryMinSpeed = 0.65;
        k.attack.timer = k.attack.recoveryDuration;
        k.attack.cooldown = k.attack.timer;
      }
    }

    // Cancel interrupted actions before they can mutate a stale target.
    if (k.action && !this.canKillerAction(k,k.action.type,k.action)) {
      if (k.action.type === "break_pallet") {
        const p = this.pallets.find(p => p.id === k.action.palletId);
        if (p) p.breakProgress = 0;
      }
      k.action = null;
    }
    // timed action (pickup / hook / break pallet / kick gen / place trap / open locker)
    if (k.action) {
      const a = k.action;
      a.timer += dt;
      if (a.type === "break_pallet") {
        const p = this.pallets.find((pl) => pl.id === a.palletId);
        if (!p || p.state !== "down") {
          k.action = null;
        } else {
          p.breakProgress = Math.min(1, a.timer / a.duration);
          k.facing = Math.atan2(p.y - k.y, p.x - k.x);
          if (a.timer >= a.duration) {
            I.breakPalletInstant(this, k, p);
            p.breakProgress = 0;
            k.action = null;
            this._opts = null;
          }
        }
      } else if (a.type === "place_trap") {
        if (a.timer >= a.duration) {
          k.action = null;
          this.placeTrap(k);
        }
      } else if (a.timer >= a.duration) {
        k.action = null;
        if (a.type === "pickup") {
          const s = this.survivors.find((sv) => sv.id === a.survivorId);
          const pickable = s && !this.isSurvivorInvincible(s) && (s.status === "downed" || (s.status === "injured" && this.time < (s.pinnedUntil || 0)));
          if (pickable) {
            if (s.status === "injured") s.status = "downed";
            I.startCarry(this, k, s);
          }
        } else if (a.type === "hook") {
          const s = this.survivors.find((sv) => sv.id === a.survivorId);
          const hook = this.hooks.find((h) => h.id === a.hookId);
          if (s && hook && k.carryingId === s.id && !hook.survivorId) {
            I.hookSurvivor(this, k, s, hook);
            
          }
        } else if (a.type === "close_hatch") {
          if (this.hatch?.open) {
            this.hatch.open = false;
            this.hatch.closed = true;
            this.powerExitGates();
            this.pushMessage("The hatch is sealed. Endgame Collapse has begun!");
          }
        } else if (a.type === "kick_gen") {
          const g = this.generators.find((gg) => gg.id === a.genId);
          if (g && !g.repaired && !g.kickLocked && g.regressionEvents < 8 && g.progress > 0 && g.repairingIds.length === 0) {
            g.wiretapUntil = 0;
            g.wiretapOwnerId = null;
            const before = g.progress;
            const damage = Math.min(before, (5 + (mods.kickDamage || 0)) * this.recorderScale(k, "generator"));
            g.progress = Math.max(0, before - damage);
            originalEvent(this,k,"kick",{gen:g,before});
            if (before - g.progress >= 2.5) g.regressionEvents++;
            g.kickLocked = g.progress > 0;
            g.kickUnlockProgress = g.kickLocked ? Math.max(0, g.progress - 5) : null;
            g.kickRepairUnlockProgress = g.kickLocked ? Math.min(100, g.progress + 5) : null;
            g.regressing = g.progress > 0;
            k.stats.kicks++;
            this.audio.generatorKickAt?.(g.x,g.y);
            this.spawnBurst(g.x, g.y, "#eab308", 8);
            this.pushMessage(`${k.isPlayer ? "You" : k.name} damaged a generator`);
            I.addClue(this, g.x, g.y, "kick");
            this.alertKillerTo(g.x, g.y, "kick");
          }
        } else if (a.type === "open_locker") {
          const l = this.lockers.find((lk) => lk.id === a.lockerId);
          if (l) l.animState={type:"searched",startedAt:this.time,duration:.24};
          if (l && l.occupantId) {
            const s = this.survivors.find((sv) => sv.id === l.occupantId);
            if (s && !this.isSurvivorInvincible(s) && s.inLockerId === l.id && ["healthy","injured"].includes(s.status)) {
              l.occupantId = null;
              s.inLockerId = null;
              s.pinnedUntil = 0;
              s.path = null;
              s.skillCheck = null;
              if (s.status === "healthy") s.status = "injured";
              s.status = "downed";
              this.pushMessage(`${s.isPlayer ? "You were" : s.name + " was"} found in a locker!`);
              this.audio.hit();
              I.startCarry(this, k, s);
            }
          } else {
            this.audio.click();
          }
        }
      }
    }

    // carried survivor follows the killer
    if (k.carryingId) {
      const s = this.survivors.find((sv) => sv.id === k.carryingId);
      if (s && s.status === "carried") {
        s.x = k.x + Math.cos(k.facing) * 15;
        s.y = k.y + Math.sin(k.facing) * 15;
        s.vx = k.vx;
        s.vy = k.vy;
        s.facing = k.facing;
      } else if (!s || s.status !== "carried") {
        k.carryingId = null;
        if (k.status === "carrying") k.status = "idle";
      }
    }
  }

  updateTraps(dt) {
    if (this.traps.length === 0) return;
    const ab = this.killerDef.ability;
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i];
      if (t.armTimer > 0) {
        t.armTimer -= dt;
        continue;
      }
      if (!t.triggered) {
        for (const s of this.survivors) {
          if (this.isSurvivorInvincible(s)) continue;
          if (s.status !== "healthy" && s.status !== "injured") continue;
          if (s.inLockerId || s.vault || this.time < (s.pinnedUntil || 0)) continue;
          if (I.dist(s.x, s.y, t.x, t.y) < ab.triggerRadius * (t.radius ? t.radius / 18 : 1) &&
              pathClear(this.map,t.x,t.y,s.x,s.y,{...this.getPathOpts(),radius:1})) {
            t.triggered = true;
            t.triggeredAt = this.time;
            t.triggeredBy = s.id;
            t.pinTimer = Math.min(4, Math.max(0.5, ab.pinTime + (this.killer.mods?.trapPinBonus || 0)));
            if (s.status === "healthy") s.status = "injured";
            s.pinnedUntil = this.time + Math.min(4, Math.max(0.5, ab.pinTime + (this.killer.mods?.trapPinBonus || 0)));
            this.applyStatusEffect(s, "hindered", 5);
            this.applyStatusEffect(s, "exposed", 6);
            I.clearSurvivorWork(s);
            s.path = null;
            s.vx = 0;
            s.vy = 0;
            this.killer.stats.trapsTriggered++;
            this.audio.trapSnap();
            this.spawnBurst(t.x, t.y, "#fbbf24", 10);
            this.pushMessage(`${s.isPlayer ? "You are" : s.name + " is"} caught in a trap!`);
            this.trapAlert = { survivorId: s.id, x: s.x, y: s.y, t: this.time };
            I.addClue(this, t.x, t.y, "trap");
            this.alertKillerTo(t.x, t.y, "trap");
            break;
          }
        }
      } else {
        const sv = this.survivors.find((s) => s.id === t.triggeredBy);
        t.pinTimer = sv && ["healthy","injured"].includes(sv.status) ? Math.max(0,(sv.pinnedUntil || 0) - this.time) : 0;
        if (t.pinTimer <= 0) {
          if (sv && this.time >= sv.pinnedUntil - 0.05) sv.pinnedUntil = 0;
          if (this.killer.type === "trapper") {
            this.killer.trapsLeft = Math.min(ab.maxTraps, this.killer.trapsLeft + 1);
            if (t.spotIndex !== undefined && this.killer.ai.trapSpots && this.killer.ai.trapSpots[t.spotIndex]) {
              this.killer.ai.trapSpots[t.spotIndex].placed = false;
            }
          }
          this.traps.splice(i, 1);
        }
      }
    }
  }

  updateEscapes() {
    for (const s of this.survivors) {
      if (s.status === "escaped" || s.status === "sacrificed" || s.status === "carried" || s.status === "hooked") continue;
      if (s.inLockerId || s.vault || this.isPickupLocked(s) || this.time < (s.pinnedUntil || 0)) continue;
      for (const g of this.gates) {
        if (!g.open) continue;
        if (I.dist(s.x, s.y, g.x, g.y) < 28) {
          I.clearSurvivorWork(s);
          s.status = "escaped";
          s.escapedAt = this.time;
          s.path = null;
          s.vault = null;
          this.audio.escape();
          this.spawnBurst(s.x, s.y, "#22c55e", 10);
          this.pushMessage(`${s.isPlayer ? "You escaped!" : s.name + " escaped!"}`);
          break;
        }
      }
    }
  }

  spawnHatch(survivor) {
    const {width:w,height:h} = this.map;
    const opts = this.getPathOpts();
    const occupied = [...this.generators,...this.hooks,...this.pallets,...this.lockers,...this.windows,...this.removalBoxes,...this.gates];
    const sx = Math.floor(survivor.x/TILE), sy = Math.floor(survivor.y/TILE);
    const floor = (x,y) => x>0 && y>0 && x<w-1 && y<h-1 && !this.map.isBlockedTile(x,y,opts);
    // The actor may be in a locker or temporarily positioned on an obstacle.
    // Seed from the nearest adjacent floor, never from an arbitrary disconnected region.
    let origin = null;
    for(let r=0;r<=2 && !origin;r++) {
      for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++) {
        if(!floor(sx+dx,sy+dy)) continue;
        const point=tileCenter(sx+dx,sy+dy);
        const d=I.dist(survivor.x,survivor.y,point.x,point.y);
        if(!origin || d<origin.d) origin={tx:sx+dx,ty:sy+dy,d};
      }
    }
    if(!origin) return false;
    const distances=new Int16Array(w*h).fill(-1);
    const queue=[origin.ty*w+origin.tx]; distances[queue[0]]=0;
    for(let i=0;i<queue.length;i++){
      const key=queue[i], x=key%w,y=Math.floor(key/w);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,ny=y+dy,next=ny*w+nx;
        if(!floor(nx,ny)||distances[next]>=0)continue;
        distances[next]=distances[key]+1;queue.push(next);
      }
    }
    const candidates=queue.map(key=>({...tileCenter(key%w,Math.floor(key/w)),walk:distances[key]*TILE}))
      .filter(p=>occupied.every(o=>I.dist(p.x,p.y,o.x,o.y)>85));
    // Keep the search meaningful without sending the final survivor across the entire arena.
    const preferred=candidates.filter(p=>p.walk>=320&&p.walk<=1120&&I.dist(this.killer.x,this.killer.y,p.x,p.y)>160);
    const pool=preferred.length?preferred:candidates.length?candidates:queue.map(key=>tileCenter(key%w,Math.floor(key/w)));
    const spot=pool[Math.floor(Math.random()*pool.length)];
    this.hatch={id:"hatch",x:spot.x,y:spot.y,open:true,progress:0};
    this.hatchSpawned=true;
    this.pushMessage("The hatch has appeared. Find it and escape!");
    return true;
  }

  checkEnd() {
    if (this.ended) return;
    const alive = this.survivors.filter((s) => s.status !== "escaped" && s.status !== "sacrificed");
    // Preserve the existing hook timers and self-unhook opportunities even in endgame.
    if (alive.length === 1 && !this.hatchSpawned) this.spawnHatch(alive[0]);
    if (this.config.fullMatchEvaluation) {
      if (alive.length > 0) return;
      const kills = this.survivors.filter((s) => s.status === "sacrificed").length;
      this.finish(kills >= 3 ? "killer" : "survivors", this.mode === "survivor" ? (this.playerSurvivor.status === "escaped" ? "escaped" : "sacrificed") : (kills >= 3 ? "win" : "lose"));
      return;
    }
    if (this.mode === "survivor") {
      const ps = this.playerSurvivor;
      if (ps.status === "escaped") {
        this.finish("survivors", "escaped");
      } else if (ps.status === "sacrificed") {
        this.finish("killer", "sacrificed");
      } else if (alive.length === 0) {
        this.finish("killer", "sacrificed");
      }
    } else {
      if (alive.length === 0) {
        const kills = this.survivors.filter((s) => s.status === "sacrificed").length;
        this.finish(kills >= 3 ? "killer" : "survivors", kills >= 3 ? "win" : "lose");
      }
    }
  }

  finish(winner, playerOutcome) {
    if (this.ended) return;
    const ps = this.playerSurvivor;
    this.ended = true;
    this.result = {
      winner,
      playerOutcome,
      mode: this.mode,
      killerType: this.killerType,
      killerName: this.killerDef.name,
      time: this.time,
      mapId: this.layout.mapId || null,
      mapName: this.layout.mapName || "Unknown Map",
      mapTheme: this.layout.theme || this.layout.mapTheme || null,
      gensDone: this.gensDone,
      kills: this.survivors.filter((s) => s.status === "sacrificed").length,
      escapes: this.survivors.filter((s) => s.status === "escaped").length,
      survivors: this.survivors.map((s) => ({
        name: s.isPlayer ? "You" : s.name,
        label: s.archetype ? s.archetype.label : "You",
        status: s.status,
        hookStage: s.hookStage,
         selfUnhookAnimation: s.selfUnhookAnimation || 0,
        isPlayer: s.isPlayer,
        color: s.color,
        stats: { ...s.stats },
      })),
      killerStats: { ...this.killer.stats },
      killerPerks: (this.mode === "killer" ? (this.config.perks || []) : (this.killer.perkIds || [])).map((id) => { const p = ALL_PERKS.find((item) => item.id === id); return p ? { id: p.id, name: p.name, icon: p.icon || "✦", description: p.description } : null; }).filter(Boolean),
      survivorLoadouts: this.survivors.map((sv) => ({ name: sv.isPlayer ? "You" : sv.name, build: sv.metaBuildType || null, perks: (sv.isPlayer ? (this.mode === "survivor" ? (this.config.perks || []) : []) : (sv.perkIds || [])).map((id) => { const p = ALL_PERKS.find((item) => item.id === id); return p ? { id: p.id, name: p.name, icon: p.icon || "✦", description: p.description } : null; }).filter(Boolean), addons: (sv.isPlayer && this.mode === "survivor" ? (this.config.addons || []) : (sv.addonIds || [])).map((id) => { const a = ADDON_CATALOGUE.find((item) => item.id === id); return a ? { id: a.id, name: a.name, rarity: a.rarity, description: a.description } : null; }).filter(Boolean) })),
      survivorPerks: (this.mode === "survivor" ? (this.config.perks || []) : []).map((id) => { const p = ALL_PERKS.find((item) => item.id === id); return p ? { id: p.id, name: p.name, icon: p.icon || "✦", description: p.description } : null; }).filter(Boolean),
      playerAddons: (this.mode === "survivor" ? (this.config.addons || []) : []).map((id) => { const a = ADDON_CATALOGUE.find((item) => item.id === id); return a ? { id: a.id, name: a.name, rarity: a.rarity, description: a.description } : null; }).filter(Boolean),
      playerItem: this.mode === "survivor" && ps.itemId ? { id: ps.itemId, name: SURVIVOR_ITEMS.find((item) => item.id === ps.itemId)?.name || ps.itemId, charges: ps.itemCharges || 0, maxCharges: SURVIVOR_ITEMS.find((item) => item.id === ps.itemId)?.charges || 0 } : null,
      playerStats: this.mode === "survivor" ? { ...this.playerSurvivor.stats } : { ...this.killer.stats },
    };
    this.emitSnapshot(true);
    if (this.onEnd) this.onEnd(this.result);
  }

  objectiveText() {
    if (this.mode === "survivor") {
      if (this.hatch?.open && this.survivors.filter((s) => s.status !== "escaped" && s.status !== "sacrificed").length === 1) return "Find the hatch and escape";
      if (this.powerOn) return "Escape through an exit gate";
      return `Repair generators (${this.gensDone}/5)`;
    }
    const kills = this.survivors.filter((s) => s.status === "sacrificed").length;
    if (this.powerOn) return `Stop the survivors escaping (${kills}/4 sacrificed)`;
    return `Sacrifice survivors (${kills}/4)`;
  }

  emitSnapshot() {
    if (!this.onSnapshot) return;
    const k = this.killer;
    const ps = this.playerSurvivor;
    const snap = {
      time: this.time,
      mode: this.mode,
      killerType: this.killerType,
      killerName: this.killerDef.name,
      gensDone: this.gensDone,
      gensNeeded: 5,
      powerOn: this.powerOn,
      collapseRemaining: this.endgameCollapse?.remaining ?? null,
      objective: this.objectiveText(),
      feedback: this.playerFeedback?.expiresAt > this.time ? this.playerFeedback : null,
      prompt: this.playerContext ? this.playerContext.label : null,
      promptHold: this.playerContext ? !!this.playerContext.hold : false,
      canSelfUnhook: !!ps && ps.status === "hooked" && ps.hookStage === 2 && ps.hookTimer > 0 && (ps.selfUnhookAttempts || 0) < 3 && this.time >= (ps.nextSelfUnhookAt || 0),
      canInteract: !!this.playerContext,
      interactionLabel: this.playerContext ? (this.playerContext.type === "repair" && this.time < (this.playerContext.obj?.blockedUntil || 0) ? "Blocked" : ({ repair: "Repair", rescue: "Unhook", revive: "Revive", heal: "Heal", gate: "Exit Gate", pallet_drop: "Drop Pallet", vault_pallet: "Vault", vault_window: "Vault", locker_enter: "Hide", locker_exit: "Exit Locker", self_heal: "Heal", self_recover: "Recover", hatch: "Escape", remove_implant: "Remove Implant", struggle: "Struggle", wiggle: "Break Free", pinned: "Break Free", hook: "Hook", pickup: "Pick Up", break_pallet: "Break", kick_gen: "Kick Gen", open_locker: "Open Locker" }[this.playerContext.type] || "Interact")) : "",
      survivors: this.survivors.map((s) => ({
        id: s.id,
        name: s.isPlayer ? "You" : s.name,
        label: s.archetype ? s.archetype.label : "You",
        isPlayer: s.isPlayer,
        color: s.isPlayer && this.mode === "survivor" ? PLAYER_SURVIVOR_COLOR : s.color,
        status: s.status,
        hasImplant: !!s.hasImplant,
        infection: s.infection || 0,
        implantTimer: s.implantTimer || 0,
        implantMax: s.implantMax || 0,
        removeProgress: s.removeProgress || 0,
        implantSearched: (s.implantSearched || []).length,
        implantStations: this.removalBoxes.length,
        statusEffects: Object.entries(s.statusEffects || {}).filter(([, time]) => time > 0).map(([name, time]) => ({ name, time })),
        hookStage: s.hookStage,
        hookTimer: s.hookTimer,
        recover: s.status === "downed" ? s.recoverProgress : 0,
        bleedout: s.status === "downed" ? (s.bleedoutTimer ?? 90) : 0,
        revive: s.status === "downed" ? s.reviveProgress : 0,
        heal: s.status === "injured" ? s.healProgress : 0,
        rescue: s.status === "hooked" ? s.rescueProgress : 0,
        wiggle: s.status === "carried" ? s.wiggle || 0 : 0,
        inLocker: !!s.inLockerId,
        repairGenId: s.repairTargetId || null,
      })),
      gates: this.gates.map((g) => ({
        id: g.id,
        side: g.side,
        progress: g.progress,
        open: g.open,
        powered: g.powered,
      })),
      loadout: {
        perks: (this.config.perks || []).map((id) => { const perk = ALL_PERKS.find((item) => item.id === id); if (!perk) return null; const readyAt = perk.id === "sprint_burst" ? ps?.chasePerkReadyAt : perk.id === "lithe" ? ps?.postVaultReadyAt : perk.id === "dead_hard" ? ps?.deadHardReadyAt : 0; const total = perk.id === "sprint_burst" ? this.playerMods.chaseCooldown : perk.id === "lithe" ? this.playerMods.postVaultCooldown : perk.id === "dead_hard" ? 40 : 0; return { id: perk.id, name: perk.name, icon: perk.sourceIcon || perk.icon, implemented: perk.implemented !== false, stacks: perk.id === "fire_up" || perk.id === "play_food" ? this.gensDone : perk.id === "hex_devour" ? Math.min(5, this.killer.stats.hooks) : perk.id === "save_best" ? (this.killer.perkStacks?.save_best || 0) : perk.id === "iron_skin" ? Math.max(0, 1 - (ps?.perkHitCount || 0)) : 0, activeAbility: this.mode === "survivor" && ["dead_hard", "clairvoyance", "wiretap"].includes(perk.id), abilityReady: this.playerPerkState(ps, perk.id).ready, abilityReason: this.playerPerkState(ps, perk.id).reason, cooldownRemaining: Math.max(0, (readyAt || 0) - this.time), cooldownTotal: total || 0, ...(originalPerkHUD(this, ps || k, perk.id) || {}) }; }).filter(Boolean),
        addons: (this.config.addons || []).map((id) => { const addon = ADDON_CATALOGUE.find((item) => item.id === id); return addon ? { id: addon.id, name: addon.name, rarity: addon.rarity, implemented: addon.implemented } : null; }).filter(Boolean),
      },
      player:
        this.mode === "survivor"
          ? {
              status: ps.status,
              hookStage: ps.hookStage,
              hookTimer: ps.hookTimer,
              pinned: this.time < (ps.pinnedUntil || 0),
              wiggle: ps.wiggle || 0,
              hasSkillCheck: !!ps.skillCheck,
            }
          : {
              killerType: this.killerType,
              dormantTimer: k.dormantTimer || 0,
              abilityName: this.killerDef.ability.name,
              abilityCooldown: k.abilityCooldown,
              abilityMax: this.killerType === "stalker" ? this.killerDef.ability.cooldown * (k.mods?.abilityCooldownMult || 1) : this.killerDef.ability.cooldown,
              rushCharges: k.type === "stalker" ? this.rushCharges(k) : 0,
              rushMaxCharges: this.killerDef.ability.maxCharges || 0,
              rushRecharge: k.rushRecharges?.length ? Math.min(...k.rushRecharges) : 0,
              sporeCharge: k.sporeCharge ?? 100,
              sporeRecharging: !!k.sporeRecharging,
              corruptPurgeRemaining: Math.max(0, (k.corruptPurgeUntil || 0) - this.time),
              trapsLeft: k.trapsLeft,
              maxTraps: this.killerDef.ability.maxTraps || 0,
              carrying: !!k.carryingId,
              carryingName: k.carryingId
                ? (this.survivors.find((s) => s.id === k.carryingId) || {}).name || ""
                : null,
              stunTimer: k.status === "stunned" ? k.stunTimer : 0,
              attackPhase: k.attack.phase,
               statusEffects: Object.entries(k.statusEffects || {}).filter(([, time]) => time > 0).map(([name, time]) => ({ name, time })),
              autoHit: !!this.input.autoHit,
              actionType: k.action ? k.action.type : null,
              actionProgress: k.action ? Math.min(1, k.action.timer / k.action.duration) : 0,
            },
      messages: [],
      debug: {
        fps: this.debug.fps,
        frameMs: this.debug.frameMs,
        updateMs: this.debug.updateMs,
        renderMs: this.debug.renderMs,
        snapshotMs: this.debug.snapshotMs,
        callbackMs: this.debug.callbackMs,
        longTaskMs: this.debug.longTaskMs,
        longTaskCount: this.debug.longTaskCount,
        longTaskRecentCount: this.debug.longTaskRecentCount,
        longTaskRecentMax: this.debug.longTaskRecentMax,
        aiMs: this.debug.aiMs,
        aiMax: this.debug.aiMax,
        entities:
          this.survivors.length +
          1 +
          this.generators.length +
          this.hooks.length +
          this.pallets.length +
          this.windows.length +
          this.lockers.length +
          this.gates.length +
          this.traps.length,
      },
      result: this.result,
    };
    this.onSnapshot(snap);
  }
}