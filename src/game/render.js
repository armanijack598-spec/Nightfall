// Canvas 2D renderer for NIGHTFALL: THE LAST CIRCUIT
import { TILE, MAP_W, MAP_H, WORLD_W, WORLD_H, COLORS, SURVIVOR_BASE } from "./config";
import { T_FLOOR, T_WALL, T_WINDOW, T_CRATE, T_GATE, hasLOS } from "./navigation";
import { dist, killerSight } from "./interactions";
import { originalKillerAura, originalSurvivorAura } from "./originalPerks.js";
import { sampleSurvivorPose, sampleKillerPose, drawSurvivorBody, drawKillerBody, eventProgress, smooth } from "./characterArt.js";

import { ARENA_MATERIALS, materialHash, buildMaterialAtlas } from "./arenaArt.js";

export class Renderer {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.ctx = canvas.getContext("2d");
    this.dpr = 1;
    this.w = 0;
    this.h = 0;
    this.cam = { x: WORLD_W / 2, y: WORLD_H / 2, scale: 1, init: false };
    this.fogGrad = null;
    this.heartGrad = null;
    this.bg = this._buildBackground();
    this._onResize = () => this.resize();
    this.resize();
    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
    }
    window.addEventListener("resize", this._onResize);
    window.addEventListener("orientationchange", this._onResize);
  }

  destroy() {
    if (this.ro) this.ro.disconnect();
    window.removeEventListener("resize", this._onResize);
    window.removeEventListener("orientationchange", this._onResize);
  }

  resize() {
    const c = this.canvas;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || c.clientWidth || 800));
    const cssH = Math.max(1, Math.round(rect.height || c.clientHeight || 450));
    // Restore some mobile sharpness while retaining a conservative fill-rate cap.
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    const dpr = Math.min(isMobile ? 1.25 : 1.5, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.w = cssW;
    this.h = cssH;
    const pw = Math.round(cssW * dpr);
    const ph = Math.round(cssH * dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
    const ctx = this.ctx;
    const cx = cssW / 2;
    const cy = cssH / 2;
    this.fogGrad = ctx.createRadialGradient(cx, cy, Math.min(cssW, cssH) * 0.2, cx, cy, Math.max(cssW, cssH) * 0.62);
    this.fogGrad.addColorStop(0, "rgba(4,7,14,0)");
    this.fogGrad.addColorStop(0.65, "rgba(4,7,14,0.35)");
    this.fogGrad.addColorStop(1, "rgba(4,7,14,0.86)");
    this.heartGrad = ctx.createRadialGradient(cx, cy, Math.min(cssW, cssH) * 0.3, cx, cy, Math.max(cssW, cssH) * 0.68);
    this.heartGrad.addColorStop(0, "rgba(220,38,38,0)");
    this.heartGrad.addColorStop(0.7, "rgba(220,38,38,0.35)");
    this.heartGrad.addColorStop(1, "rgba(220,38,38,0.9)");
  }

  _buildBackground() {
    const game = this.game;
    const map = game.map;
    const cv = document.createElement("canvas");
    cv.width = WORLD_W;
    cv.height = WORLD_H;
    const g = cv.getContext("2d");
    const material = ARENA_MATERIALS[game.layout.mapId] || ARENA_MATERIALS["nightfall-broken-circuit"];
    const atlas=buildMaterialAtlas((width,height)=>{
      const tile=document.createElement("canvas");tile.width=width;tile.height=height;return tile;
    },material);

    // base fill
    g.fillStyle = "#070b14";
    g.fillRect(0, 0, WORLD_W, WORLD_H);

    // floor tiles
    for (let ty = 0; ty < MAP_H; ty++) {
      for (let tx = 0; tx < MAP_W; tx++) {
        const t = map.tileAt(tx, ty);
        const px = tx * TILE;
        const py = ty * TILE;
        if (t === T_FLOOR || t === T_GATE) {
          g.drawImage(atlas.floor[materialHash(tx,ty)%atlas.floor.length],px,py);

        }
      }
    }

    // Broad, low-contrast wear and damp patches cross tile seams. Baked
    // before obstacles so these never conceal or change the collision layout.
    for(let ty=2;ty<MAP_H-2;ty+=3)for(let tx=2;tx<MAP_W-2;tx+=3){
      const h=materialHash(tx,ty,40);
      if(h%3!==0 || map.tileAt(tx,ty)!==T_FLOOR)continue;
      const x=(tx+.5)*TILE,y=(ty+.5)*TILE,radius=25+(h>>>9)%45;
      const patch=g.createRadialGradient(x,y,0,x,y,radius);
      const tint=material.type==="moss"?"93,117,71":material.type==="metal"?"146,85,53":material.type==="stone"?"106,114,110":"153,108,68";
      patch.addColorStop(0,`rgba(${tint},.12)`);patch.addColorStop(1,`rgba(${tint},0)`);
      g.fillStyle=patch;g.fillRect(x-radius,y-radius,radius*2,radius*2);
    }

    // Authored, non-colliding scenery is baked into the static map canvas.
    const industrial = game.layout.mapId === "nightfall-broken-circuit";
    const cemetery = game.layout.mapId === "nightfall-hollow-grounds";
    for (const item of game.layout.decorations || []) {
      const x = (item.x + 0.5) * TILE, y = (item.y + 0.5) * TILE;
      g.save(); g.globalAlpha = industrial ? 0.86 : 1; g.translate(x, y);
      g.fillStyle = "rgba(0,0,0,0.28)"; g.beginPath(); g.ellipse(2, 8, 15, 6, 0, 0, Math.PI * 2); g.fill();
      if (item.type === "tree") {
        g.fillStyle = "#352f27"; g.fillRect(-3, -2, 6, 17);
        g.fillStyle = "#183a31"; g.beginPath(); g.ellipse(0, -7, 17, 13, -0.2, 0, Math.PI * 2); g.fill();
        const crown = ["#243f32","#34513b","#466248","#62805a"];
        for(let n=0;n<12;n++){
          const a=materialHash(item.x,item.y,n), ang=(a%360)*Math.PI/180;
          const rr=3+(a>>>8)%11;
          g.fillStyle=crown[n%4];g.beginPath();g.ellipse(Math.cos(ang)*rr,-7+Math.sin(ang)*rr*.75,4+(a%5),3+(a%3),ang,0,Math.PI*2);g.fill();
        }
        g.strokeStyle="rgba(181,204,150,.22)";g.lineWidth=1;g.beginPath();g.arc(-2,-8,12,Math.PI*1.05,Math.PI*1.72);g.stroke();
      } else if (item.type === "grave") {
        g.fillStyle="#252e36";g.fillRect(-10,4,20,8);
        g.fillStyle="#525d65";g.beginPath();g.moveTo(-8,8);g.lineTo(-8,-7);g.quadraticCurveTo(0,-19,8,-7);g.lineTo(8,8);g.closePath();g.fill();
        g.strokeStyle="#7d8989";g.lineWidth=1.5;g.stroke();
        g.fillStyle="#25343b";g.fillRect(-1,-7,2,10);g.fillRect(-4,-4,8,2);
        g.fillStyle="rgba(162,167,161,.22)";g.fillRect(-5,4,10,1);
      } else if (item.type === "barrel") {
        const barrel=g.createLinearGradient(-9,0,9,0);barrel.addColorStop(0,"#25323a");barrel.addColorStop(.4,"#73848a");barrel.addColorStop(1,"#25323a");
        g.fillStyle=barrel;g.fillRect(-8,-9,16,18);
        g.fillStyle="#546268";g.beginPath();g.ellipse(0,-9,8,4,0,0,Math.PI*2);g.fill();
        g.strokeStyle="#28363d";g.lineWidth=2;for(const yy of [-4,5]){g.beginPath();g.ellipse(0,yy,8,2,0,0,Math.PI);g.stroke();}
        g.fillStyle="#a68b63";g.fillRect(-3,-10,4,2);
      } else if (item.type === "cable") {
        g.strokeStyle = "#111827"; g.lineWidth = 3; g.beginPath(); g.moveTo(-16, -3); g.bezierCurveTo(-7, -13, 7, 12, 16, 1); g.stroke();
        g.strokeStyle = "rgba(148,163,184,0.25)"; g.lineWidth = 1; g.stroke();
      } else if (item.type === "debris") {
        g.fillStyle = "#475569"; g.beginPath(); g.moveTo(-12, 5); g.lineTo(-6, -7); g.lineTo(1, -3); g.lineTo(10, -9); g.lineTo(13, 7); g.closePath(); g.fill();
        g.strokeStyle = "rgba(203,213,225,0.2)"; g.stroke();
      } else if (item.type === "stone") {
        g.fillStyle = cemetery ? "#475569" : "#465047"; g.beginPath(); g.ellipse(0, 1, 12, 8, -0.25, 0, Math.PI * 2); g.fill();
        g.fillStyle = "rgba(226,232,240,0.16)"; g.beginPath(); g.ellipse(-3, -2, 5, 2, -0.2, 0, Math.PI * 2); g.fill();
      } else if (item.type === "shrub" || item.type === "weed") {
        g.strokeStyle = cemetery ? "#4b5563" : "#29483b"; g.lineWidth = 2;
        for (let n = 0; n < 5; n++) { g.beginPath(); g.moveTo(0, 7); g.lineTo((n - 2) * 4, -3 - (n % 2) * 4); g.stroke(); }
        if (item.type === "shrub") { g.fillStyle = "#1f3b32"; g.beginPath(); g.ellipse(0, 0, 10, 6, 0, 0, Math.PI * 2); g.fill(); }
      }
      g.restore();
    }

    // wall shadows on floor
    for (let ty = 0; ty < MAP_H; ty++) {
      for (let tx = 0; tx < MAP_W; tx++) {
        const t = map.tileAt(tx, ty);
        if (t === T_WALL || t === T_CRATE) {
          if (map.tileAt(tx, ty + 1) === T_FLOOR) {
            const grad = g.createLinearGradient(0, (ty + 1) * TILE, 0, (ty + 1) * TILE + 12);
            grad.addColorStop(0, "rgba(0,0,0,0.42)");
            grad.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = grad;
            g.fillRect(tx * TILE, (ty + 1) * TILE, TILE, 12);
          }
          if (map.tileAt(tx + 1, ty) === T_FLOOR) {
            const grad = g.createLinearGradient((tx + 1) * TILE, 0, (tx + 1) * TILE + 8, 0);
            grad.addColorStop(0, "rgba(0,0,0,0.28)");
            grad.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = grad;
            g.fillRect((tx + 1) * TILE, ty * TILE, 8, TILE);
          }
        }
      }
    }

    // walls, windows, crates
    for (let ty = 0; ty < MAP_H; ty++) {
      for (let tx = 0; tx < MAP_W; tx++) {
        const t = map.tileAt(tx, ty);
        const px = tx * TILE;
        const py = ty * TILE;
        if (t === T_WALL) {
          g.drawImage(atlas.wall[materialHash(tx,ty)%atlas.wall.length],px,py);
          // Visible structural edging follows actual map geometry.
          if(map.tileAt(tx,ty-1)!==T_WALL){
            g.fillStyle=material.cap;g.fillRect(px,py,TILE,3);
            g.fillStyle="rgba(255,255,255,.12)";g.fillRect(px,py,TILE,1);
          }
          if(map.tileAt(tx-1,ty)!==T_WALL){g.fillStyle="rgba(235,238,226,.14)";g.fillRect(px,py,2,TILE);}
          if(map.tileAt(tx,ty+1)!==T_WALL){g.fillStyle="rgba(4,11,17,.37)";g.fillRect(px,py+TILE-3,TILE,3);}
          if(map.tileAt(tx+1,ty)!==T_WALL){g.fillStyle="rgba(4,11,17,.32)";g.fillRect(px+TILE-2,py,2,TILE);}
        } else if (t === T_WINDOW) {
          g.fillStyle = material.wall[2];
          g.fillRect(px, py, TILE, TILE);
          const frame = g.createLinearGradient(px, py, px + TILE, py + TILE);
          frame.addColorStop(0, material.wall[0]); frame.addColorStop(1, material.wall[2]);
          g.fillStyle = frame;
          g.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
          g.strokeStyle = "rgba(203,213,225,0.18)"; g.lineWidth = 1;
          g.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
          // Orient the window opening along the actual wall axis.
          const axis = map.windowAxisAt(tx, ty);
          g.fillStyle = "rgba(56,189,248,0.25)";
          if (axis === "v") {
            g.fillRect(px + 1, py + 9, TILE - 2, 14);
            g.fillStyle = "#7dd3fc"; g.fillRect(px + 4, py + 12, TILE - 8, 8);
            g.fillStyle = "rgba(224,242,254,0.85)"; g.fillRect(px + 7, py + 14, TILE - 14, 2);
            g.fillStyle = "#334155"; g.fillRect(px + TILE / 2 - 1, py + 10, 2, 12);
          } else {
            g.fillRect(px + 9, py + 1, 14, TILE - 2);
            g.fillStyle = "#7dd3fc"; g.fillRect(px + 12, py + 4, 8, TILE - 8);
            g.fillStyle = "rgba(224,242,254,0.85)"; g.fillRect(px + 14, py + 7, 2, TILE - 14);
            g.fillStyle = "#334155"; g.fillRect(px + 10, py + TILE / 2 - 1, 12, 2);
          }
        } else if (t === T_CRATE) {
          g.drawImage(atlas.crate[materialHash(tx,ty)%atlas.crate.length],px,py);
        } else if (t === T_GATE) {
          g.fillStyle = "#0a1220";
          g.fillRect(px, py, TILE, TILE);
        }
      }
    }

    // subtle central vignette on world edges (outside the map is never shown)
    return cv;
  }

  render() {
    const game = this.game;
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.w;
    const h = this.h;
    if (w <= 0 || h <= 0) return;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, w, h);

    // camera focus
    const ps = game.playerSurvivor;
    let focus;
    if (game.mode === "survivor" && ps) {
      focus = ps.status === "escaped" || ps.status === "sacrificed" ? game.killer : ps;
    } else {
      focus = game.killer;
    }
    const viewHeight = game.mode === "survivor" ? 440 : 500;
    const scale = Math.max(0.8, Math.min(1.55, h / viewHeight)) / (game.mode === "survivor" ? (game.playerMods?.visionRangeMult || 1) : 1);
    const camTX = focus.x;
    const camTY = focus.y;

    if (!this.cam.init) {
      this.cam.x = camTX;
      this.cam.y = camTY;
      this.cam.scale = scale;
      this.cam.init = true;
    } else {
      this.cam.x += (camTX - this.cam.x) * 0.16;
      this.cam.y += (camTY - this.cam.y) * 0.16;
      this.cam.scale += (scale - this.cam.scale) * 0.08;
    }
    const cam = this.cam;

    {
          ctx.save();
          ctx.translate(w / 2, h / 2);
          ctx.scale(cam.scale, cam.scale);
          ctx.translate(-cam.x, -cam.y);
      
          // Sample the cached world only where the current camera can see it.
          const actualW = w/cam.scale, actualH = h/cam.scale;
          const viewLeft = cam.x - actualW/2 - 40;
          const viewRight = cam.x + actualW/2 + 40;
          const viewTop = cam.y - actualH/2 - 40;
          const viewBottom = cam.y + actualH/2 + 40;
          const bx=Math.max(0,Math.floor(viewLeft)),by=Math.max(0,Math.floor(viewTop));
          const bw=Math.min(this.bg.width,Math.ceil(viewRight))-bx,bh=Math.min(this.bg.height,Math.ceil(viewBottom))-by;
          if(bw>0&&bh>0)ctx.drawImage(this.bg,bx,by,bw,bh,bx,by,bw,bh);
      
          const inView = (x, y, m) => {
            const pad = m || 40;
            return x >= viewLeft - pad && x <= viewRight + pad && y >= viewTop - pad && y <= viewBottom + pad;
          };
      
          this._drawGates(ctx, game, inView);
          this._drawHatch(ctx, game, inView);
          this._drawRemovalBoxes(ctx, game, inView);
          this._drawGenerators(ctx, game, inView);
          this._drawTrails(ctx, game, inView);
          this._drawHooks(ctx, game, inView);
          this._drawTotems(ctx, game, inView);
          this._drawLockers(ctx, game, inView);
          this._drawPallets(ctx, game, inView);
          this._drawWindowAuras(ctx, game, inView);
          this._drawTraps(ctx, game, inView);
          this._drawSporeProjectiles(ctx, game, inView);
          this._drawAlerts(ctx, game);
          this._drawSurvivors(ctx, game, inView);
          this._drawKiller(ctx, game);
          this._drawSurvivors(ctx, game, inView, true); // carried actor reads above the carrier sprite
          this._drawParticles(ctx, game);
      
          ctx.restore();
    }

    // ---- screen-space overlays ----
    // fog / vignette
    if (this.fogGrad) {
      ctx.globalAlpha = game.mode === "killer" ? 0.62 : 0.92;
      ctx.fillStyle = this.fogGrad;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    // Aura targets outside the camera are represented by screen-edge direction cues.
    this._drawAuraIndicators(ctx, game, w, h);

    // heartbeat vignette
    if (game.mode === "survivor" && ps && this.heartGrad) {
      const d = dist(ps.x, ps.y, game.killer.x, game.killer.y);
      if (d < 430 && ps.status !== "escaped" && ps.status !== "sacrificed") {
        const intensity = Math.max(0, 1 - d / 430);
        const pulse = 0.65 + 0.35 * Math.sin(game.time * 9);
        ctx.globalAlpha = Math.min(0.85, intensity * 0.75 * pulse);
        ctx.fillStyle = this.heartGrad;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }
    }

    // skill check UI
    if (game.mode === "survivor" && ps && ps.skillCheck) {
      this._drawSkillCheck(ctx, ps.skillCheck, w, h);
    }

    // trap pin / struggle prompts handled by HUD; draw "!" for killer nearby
    if (game.mode === "survivor" && ps && (ps.status === "hooked" || ps.status === "carried")) {
      // nothing extra
    }
  }

  _drawAuraIndicators(ctx, game, w, h) {
    const ps = game.playerSurvivor;
    const cam = this.cam;
    if (!cam?.init) return;
    const centerX = w / 2;
    const centerY = h / 2;
    const margin = 30;
    const candidates = [];
    const add = (target, label, color, origin, priority = 0) => {
      if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return;
      const distance = origin ? dist(origin.x, origin.y, target.x, target.y) : 0;
      const sx = centerX + (target.x - cam.x) * cam.scale;
      const sy = centerY + (target.y - cam.y) * cam.scale;
      if (sx >= margin && sx <= w - margin && sy >= margin && sy <= h - margin) return;
      candidates.push({ sx, sy, label, color, distance, priority });
    };

    if (game.mode === "survivor" && ps && ps.status !== "escaped" && ps.status !== "sacrificed") {
      const mods = game.playerMods || {};
      if (mods.showPalletAuras) {
        for (const p of game.pallets || []) {
          const range = mods.palletAuraRange || 0;
          if (p.state !== "broken" && (!range || dist(ps.x, ps.y, p.x, p.y) <= range)) add(p, "PALLET", "#7dd3fc", ps);
        }
      }
      if (mods.showWindowAuras || mods.showPalletAuras) {
        for (const win of game.windows || []) {
          const range = mods.windowAuraRange || 0;
          if (!range || dist(ps.x, ps.y, win.x, win.y) <= range) add(win, "WINDOW", "#7dd3fc", ps);
        }
      }
      if (mods.clairvoyance && game.time < (ps.clairvoyanceUntil || 0)) {
        for (const gen of game.generators || []) if (dist(ps.x, ps.y, gen.x, gen.y) <= 64 * 28) add(gen, "CLAIRVOYANCE GEN", "#a78bfa", ps, 2);
        for (const gate of game.gates || []) if (dist(ps.x, ps.y, gate.x, gate.y) <= 64 * 28) add(gate, "CLAIRVOYANCE EXIT", "#a78bfa", ps, 2);
        if (game.hatch && dist(ps.x, ps.y, game.hatch.x, game.hatch.y) <= 64 * 28) add(game.hatch, "CLAIRVOYANCE HATCH", "#a78bfa", ps, 2);
      }
      // Brief power-on waypoint for every survivor; gate aura perks remain persistent.
      if (game.powerOn && !mods.showGateAuras && game.time < (game.gatesPoweredAt ?? -Infinity)+6) {
        for(const gate of game.gates || [])add(gate,"EXIT GATE","#fbbf24",ps,2);
      }
      if (mods.showGateAuras && game.powerOn) {
        for (const gate of game.gates || []) add(gate, "EXIT GATE", "#fbbf24", ps, 2);
      }
      if (mods.injuredSurvivorAuraRange > 0) {
        for (const teammate of game.survivors || []) {
          if (teammate.id === ps.id || !["injured", "downed"].includes(teammate.status)) continue;
          if (dist(ps.x, ps.y, teammate.x, teammate.y) <= mods.injuredSurvivorAuraRange) add(teammate, "SURVIVOR", "#fda4af", ps, 2);
        }
      }
      if (mods.bloodPact) {
        const obsession = game.survivors?.find((survivor) => survivor.id === game.obsessionId);
        const injured = ["injured", "downed"].includes(ps.status) || ["injured", "downed"].includes(obsession?.status);
        if (obsession && obsession.id !== ps.id && injured) add(obsession, "OBSESSION", "#c084fc", ps, 2);
      } else if (ps.id === game.obsessionId) {
        const pactOwner = game.survivors?.find((survivor) => survivor.id !== ps.id && survivor.mods?.bloodPact);
        if (pactOwner && ["injured", "downed"].includes(pactOwner.status)) add(pactOwner, "BLOOD PACT", "#c084fc", ps, 2);
      }
      if (ps.id === game.obsessionId && game.time < (ps.rancorKillerAuraUntil || 0)) add(game.killer, "RANCOR KILLER", "#f472b6", ps, 3);
      if (mods.kindred) {
        const hooked = game.survivors?.find((survivor) => survivor.status === "hooked");
        if (ps.status === "hooked" || hooked) {
          for (const teammate of game.survivors || []) {
            if (teammate.id !== ps.id && !["escaped", "sacrificed"].includes(teammate.status)) add(teammate, "SURVIVOR", "#fda4af", ps, 2);
          }
          const anchor = ps.status === "hooked" ? ps : hooked;
          if (anchor && dist(game.killer.x, game.killer.y, anchor.x, anchor.y) <= 16 * 28) add(game.killer, "KILLER", "#7dd3fc", ps, 3);
        }
      }
      if (mods.showHookAuras || (mods.saboteur && game.killer?.carryingId)) {
        const carried = game.survivors.find((survivor) => survivor.id === game.killer.carryingId);
        for (const hook of game.hooks || []) {
          if (mods.saboteur && carried && dist(carried.x, carried.y, hook.x, hook.y) > 56 * 28) continue;
          add(hook, "HOOK", game.killerType === "infector" ? "#a3e635" : "#fca5a5", carried || ps);
        }
      }
      const unfinished = (game.generators || []).filter((g) => !g.repaired);
      const nearest = mods.nearestGeneratorAura
        ? unfinished.reduce((best, gen) => !best || dist(gen.x, gen.y, game.killer.x, game.killer.y) < dist(best.x, best.y, game.killer.x, game.killer.y) ? gen : best, null)
        : null;
      for (const gen of game.generators || []) {
        if ((mods.showStartedGenerators && gen.progress > 0) || (nearest && nearest.id === gen.id)) {
          add(gen, nearest?.id === gen.id ? "NEAREST GEN" : "WORKED GEN", nearest?.id === gen.id ? "#7dd3fc" : "#86efac", ps, nearest?.id === gen.id ? 2 : 1);
        }
      }
      const auraRange = ps.statusEffects?.blindness || ps.statusEffects?.oblivious ? 0 : (mods.survivorAuraRange || 0);
      if (originalSurvivorAura(game,ps) || (auraRange > 0 && dist(ps.x, ps.y, game.killer.x, game.killer.y) < auraRange)) {
        add(game.killer, "KILLER", "#7dd3fc", ps, 3);
      }
    } else if (game.mode === "killer") {
      const killer = game.killer;
      const mods = killer?.mods || game.emptyMods || {};
      for (const s of game.survivors || []) {
        if (s.status === "escaped" || s.status === "sacrificed" || s.inLockerId) continue;
        const d = dist(killer.x, killer.y, s.x, s.y);
        const auraRange = (mods.auraRange || 0) > d || (s.hasImplant && (mods.implantAuraRangeBonus || 0) > d);
        const rancorAura = mods.rancor && game.time < (s.rancorAuraUntil || 0);
        const devourExposed = mods.devourHope && (killer.devourTokens || 0) >= 3 && game.isHexActive("devour");
        const healingAura = (mods.healingAuraRange || 0) > d && (s.selfHealing || s.healingTargetId || s.healProgress > 0);
        if (originalKillerAura(game,killer,s) || auraRange || healingAura || rancorAura || devourExposed) add(s, rancorAura ? "RANCOR" : devourExposed ? "DEVOUR" : healingAura ? "HEALING" : (s.status === "hooked" ? "HOOKED" : "SURVIVOR"), rancorAura ? "#f472b6" : devourExposed ? "#fb7185" : healingAura ? "#86efac" : "#fda4af", killer, 3);
      }
      if (mods.gearhead && game.time < (killer.gearheadActiveUntil || 0)) {
        for (const gen of game.generators || []) {
          if (game.time < (gen.gearheadRevealedUntil || 0)) add(gen, "GEARHEAD GEN", "#7dd3fc", killer, 2);
        }
      }
    }

    if (!candidates.length) return;
    // Keep the edge readable when several revealed objects are beyond the same side.
    candidates.sort((a, b) => b.priority - a.priority || a.distance - b.distance);
    const shown = [];
    for (const item of candidates) {
      const dx = item.sx - centerX;
      const dy = item.sy - centerY;
      const angle = Math.atan2(dy, dx);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const tx = cos === 0 ? Infinity : ((w / 2 - margin) / Math.abs(cos));
      const ty = sin === 0 ? Infinity : ((h / 2 - margin) / Math.abs(sin));
      const radius = Math.min(tx, ty);
      const x = centerX + cos * radius;
      const y = centerY + sin * radius;
      if (shown.some((p) => Math.hypot(p.x - x, p.y - y) < 34)) continue;
      shown.push({ x, y });
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = "rgba(2,6,23,0.88)";
      ctx.beginPath();
      ctx.roundRect(-13, -13, 26, 26, 8);
      ctx.fill();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-3, -7);
      ctx.lineTo(-3, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const labelX = x - cos * 25;
      const labelY = y - sin * 25;
      const distanceText = item.distance > 0 ? `${Math.max(1, Math.round(item.distance / TILE))} T` : "";
      ctx.save();
      ctx.font = "bold 8px ui-monospace, monospace";
      ctx.textAlign = "center";
      const text = distanceText ? `${item.label} · ${distanceText}` : item.label;
      const width = ctx.measureText(text).width + 12;
      ctx.fillStyle = "rgba(2,6,23,0.9)";
      ctx.fillRect(labelX - width / 2, labelY - 7, width, 14);
      ctx.strokeStyle = item.color;
      ctx.globalAlpha = 0.8;
      ctx.strokeRect(labelX - width / 2, labelY - 7, width, 14);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(text, labelX, labelY + 3);
      ctx.restore();
    }
  }

  _drawHatch(ctx, game, inView) {
    const hatch = game.hatch;
    if (!hatch || !inView(hatch.x, hatch.y, 50)) return;
    const x = hatch.x, y = hatch.y, pulse = 0.55 + Math.sin(game.time * 5) * 0.15;
    const closeAction = game.killer.action?.type === "close_hatch" ? game.killer.action : null;
    const closeProgress = closeAction ? Math.max(0, Math.min(1, closeAction.timer / closeAction.duration)) : 0;
    const closed = !!hatch.closed || !hatch.open;
    ctx.save();
    ctx.shadowColor = closed ? "#fb7185" : "#86efac"; ctx.shadowBlur = 16;
    ctx.fillStyle = closed ? "rgba(28,8,16,0.98)" : "rgba(4,18,16,0.95)";
    ctx.beginPath(); ctx.ellipse(x, y, 22, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = closed ? `rgba(251,113,133,${pulse})` : `rgba(134,239,172,${pulse})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, y, 22, 15, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur=0;
    const lidProgress=closed?1:smooth(closeProgress), lidDepth=4+23*lidProgress;
    ctx.fillStyle="#263440";ctx.fillRect(x-21,y-14,42,lidDepth);
    ctx.strokeStyle=closed?"#c87c85":"#7c9f93";ctx.lineWidth=1.5;ctx.strokeRect(x-21,y-14,42,lidDepth);
    ctx.fillStyle="#738c8e";ctx.fillRect(x-19,y-13,38,1.5);
    if(lidDepth>10){
      ctx.strokeStyle="rgba(8,19,26,.64)";ctx.lineWidth=2;
      for(let n=1;n<5;n++){ctx.beginPath();ctx.moveTo(x-18,y-14+lidDepth*n/5);ctx.lineTo(x+18,y-14+lidDepth*n/5);ctx.stroke();}
      ctx.fillStyle="#b1b9af";ctx.fillRect(x-3,y-16+lidDepth,6,2);
    }
    if(!closed){
      ctx.save();ctx.beginPath();ctx.rect(x-21,y-14+lidDepth,42,Math.max(0,27-lidDepth));ctx.clip();
      const glow=ctx.createRadialGradient(x,y+7,1,x,y+7,18);
      glow.addColorStop(0,"rgba(153,231,192,.43)");glow.addColorStop(1,"rgba(153,231,192,0)");
      ctx.fillStyle=glow;ctx.beginPath();ctx.ellipse(x,y+7,19,7,0,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    ctx.shadowBlur = 0; ctx.fillStyle = "#dcfce7"; ctx.font = "bold 9px ui-monospace, monospace"; ctx.textAlign = "center";
    ctx.fillText(closed ? "SEALED" : "HATCH", x, y - 25);
    ctx.restore();
  }

  _drawRemovalBoxes(ctx, game, inView) {
    for (const box of game.removalBoxes || []) {
      if (!inView(box.x, box.y, 36)) continue;
      const x = box.x, y = box.y;
      const corrupted = !!box.corrupted;
      ctx.save();
      const active=game.survivors.some(s=>s.removingImplant && Math.hypot(s.x-x,s.y-y)<56);
      const light=corrupted?"#fda4af":"#b9ee85", shell=ctx.createLinearGradient(x-13,y-16,x+13,y+14);
      shell.addColorStop(0,"#879e91");shell.addColorStop(.48,corrupted?"#5b3243":"#426452");shell.addColorStop(1,"#172c2a");
      ctx.fillStyle="rgba(0,0,0,.45)";ctx.beginPath();ctx.ellipse(x,y+9,14,7,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=shell;ctx.fillRect(x-12,y-16,24,30);
      ctx.strokeStyle="#acd1b6";ctx.lineWidth=1;ctx.strokeRect(x-12,y-16,24,30);
      ctx.fillStyle="#162d29";ctx.fillRect(x-8,y-11,16,10);
      ctx.fillStyle=light;ctx.globalAlpha=.75+.25*Math.sin(game.time*(active?13:4)+x);
      ctx.fillRect(x-6,y-9,12,1.5);ctx.fillRect(x-6,y-6,active?4+6*(.5+.5*Math.sin(game.time*12)):7,2);ctx.globalAlpha=1;
      ctx.fillStyle="#192c2c";ctx.fillRect(x-7,y+3,14,7);
      for(let n=0;n<4;n++){ctx.fillStyle=n%2?"#647b72":"#90a89b";ctx.fillRect(x-5+n*3,y+4,2,5);}
      ctx.fillStyle=light;ctx.beginPath();ctx.arc(x+8,y-13,2,0,Math.PI*2);ctx.fill();
      ctx.font="bold 7px ui-monospace, monospace";ctx.textAlign="center";
      ctx.fillText(corrupted?"CORRUPT":"CURE",x,y+23);
      ctx.restore();
    }
  }

  _drawWindowAuras(ctx, game, inView) {
    const mods = game.playerMods || {};
    const ps = game.playerSurvivor;
    if (game.mode !== "survivor" || !(mods.showWindowAuras || mods.showPalletAuras)) return;
    for (const w of game.windows) {
      if (!inView(w.x, w.y, 24) || (mods.windowAuraRange > 0 && ps && dist(ps.x, ps.y, w.x, w.y) > mods.windowAuraRange)) continue;
      ctx.save();
      const pulse = 0.72 + Math.sin(game.time * 5 + w.x) * 0.18;
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 16;
      ctx.fillStyle = `rgba(56,189,248,${0.10 * pulse})`;
      ctx.fillRect(w.x - 19, w.y - 19, 38, 38);
      ctx.strokeStyle = `rgba(125,211,252,${pulse})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(w.x - 19, w.y - 19, 38, 38);
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#e0f2fe";
      ctx.font = "bold 8px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText("WINDOW", w.x, w.y - 23);
      ctx.restore();
    }
  }

  _drawGates(ctx, game, inView) {
    for (const g of game.gates) {
      if (!inView(g.x, g.y, 60)) continue;
      const px = g.tx * TILE;
      const py = g.ty * TILE;
      const gw = g.w * TILE;
      const gh = g.h * TILE;
      // frame
      ctx.fillStyle = "#0b1220";
      if (game.mode === "survivor" && game.powerOn && game.playerMods?.showGateAuras) {
        ctx.save();
        ctx.strokeStyle = "rgba(251,191,36,0.95)";
        ctx.shadowColor = "#fbbf24";
        ctx.shadowBlur = 18;
        ctx.lineWidth = 3;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(px - 7, py - 7, gw + 14, gh + 14);
        ctx.setLineDash([]);
        ctx.restore();
      }
      ctx.fillRect(px,py,gw,gh);
      const opened=g.open?(g.visualOpenedAt==null?1:smooth((game.time-g.visualOpenedAt)/.45)):0;
      const blocked=game.time<(g.blockedUntil||0);
      const light=blocked?"#fb7185":g.powered?"#86efac":"#d49c66";
      const innerX=px+3, innerY=py+3, innerW=gw-6, innerH=gh-6;
      ctx.save();ctx.beginPath();ctx.rect(innerX,innerY,innerW,innerH);ctx.clip();
      ctx.fillStyle=g.open?"rgba(56,120,91,.43)":"#15242d";ctx.fillRect(innerX,innerY,innerW,innerH);
      const panelH=innerH/2, shift=panelH*opened;
      const metal=ctx.createLinearGradient(innerX,0,innerX+innerW,0);
      metal.addColorStop(0,"#273640");metal.addColorStop(.5,"#627680");metal.addColorStop(1,"#25323c");
      for(const side of [-1,1]){
        const top=side<0?innerY-shift:innerY+panelH+shift;
        ctx.fillStyle=metal;ctx.fillRect(innerX,top,innerW,panelH);
        ctx.fillStyle="#233541";
        for(let n=1;n<4;n++)ctx.fillRect(innerX,top+n*panelH/4,innerW,2);
        ctx.fillStyle="#859698";ctx.fillRect(innerX,top,innerW,1.5);
        ctx.fillStyle="#c4a064";ctx.fillRect(innerX,side<0?top+panelH-3:top,innerW,3);
      }
      ctx.restore();
      ctx.strokeStyle="#9ba5a8";ctx.lineWidth=2;ctx.strokeRect(px+1,py+1,gw-2,gh-2);
      ctx.fillStyle="#253441";ctx.fillRect(px,py,gw,3);ctx.fillRect(px,py+gh-3,gw,3);
      const inward=g.side==="left"?1:-1, switchX=g.x+inward*23;
      ctx.fillStyle="#192830";ctx.fillRect(switchX-5,g.y-10,10,20);
      ctx.strokeStyle="#7a9198";ctx.lineWidth=1;ctx.strokeRect(switchX-5,g.y-10,10,20);
      ctx.fillStyle=light;ctx.fillRect(switchX-3,g.y-7,6,3);
      ctx.fillStyle="#adbcc1";ctx.fillRect(switchX-1,g.y+1+(g.opening?Math.sin(game.time*14)*1.6:0),2,5);
      if(g.open){
        // Walk-through marker remains legible even during the short door motion.
        const out=-inward, ax=g.side==="left"?66:WORLD_W-66;
        ctx.fillStyle="#86efac";ctx.beginPath();ctx.moveTo(ax+out*13,g.y);ctx.lineTo(ax-out*9,g.y-9);ctx.lineTo(ax-out*9,g.y+9);ctx.closePath();ctx.fill();
      }
      // progress bar
      if (g.progress > 0 && !g.open) {
        const inward = g.side === "left" ? 1 : -1;
        const bx = g.x + inward * 30 - 20;
        const by = g.y - 34;
        ctx.fillStyle = "rgba(2,6,14,0.8)";
        ctx.fillRect(bx - 2, by - 2, 44, 9);
        ctx.fillStyle = "#22c55e";
        ctx.fillRect(bx, by, 40 * g.progress, 5);
      }
    }
  }

  _drawGenerators(ctx, game, inView) {
    for (const gen of game.generators) {
      if (!inView(gen.x, gen.y, 50)) continue;
      const x = gen.x;
      const y = gen.y;
      // Soft radial machine glow restores visual depth without a large shadowBlur cost.
      ctx.save();
      const blocked = game.time < (gen.blockedUntil || 0);
      const glowColor = blocked ? "248,113,113" : gen.repaired ? "34,197,94" : gen.regressing ? "239,68,68" : "234,179,8";
      const glow = ctx.createRadialGradient(x, y, 3, x, y, 38);
      const pulse = gen.repaired ? 0.2 : 0.14 + (Math.sin(game.time * 4 + x) + 1) * 0.035;
      glow.addColorStop(0, `rgba(${glowColor},${pulse})`);
      glow.addColorStop(1, `rgba(${glowColor},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 38, 0, Math.PI * 2);
      ctx.fill();
      const playerMods = game.mode === "survivor" ? (game.playerMods || {}) : {};
      const nearestMarked = playerMods.nearestGeneratorAura && !gen.repaired && game.generators.filter((g) => !g.repaired).sort((a, b) => dist(a.x, a.y, game.killer.x, game.killer.y) - dist(b.x, b.y, game.killer.x, game.killer.y))[0]?.id === gen.id;
      const gearheadMarked = game.mode === "killer" && game.killer?.mods?.gearhead && game.time < (gen.gearheadRevealedUntil || 0);
      if ((playerMods.showStartedGenerators && gen.progress > 0) || nearestMarked || gearheadMarked) {
        const auraColor = gearheadMarked ? "125,211,252" : nearestMarked ? "56,189,248" : "74,222,128";
        const auraPulse = 0.72 + Math.sin(game.time * 5 + x) * 0.2;
        ctx.shadowColor = nearestMarked ? "#38bdf8" : "#4ade80";
        ctx.shadowBlur = 20;
        ctx.fillStyle = `rgba(${auraColor},${0.13 * auraPulse})`;
        ctx.beginPath();
        ctx.arc(x, y, 34 + Math.sin(game.time * 4 + x) * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${auraColor},${auraPulse})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(x, y, 31 + Math.sin(game.time * 4 + x) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = nearestMarked ? "#e0f2fe" : "#dcfce7";
        ctx.font = "bold 8px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText(gearheadMarked ? "GEARHEAD" : nearestMarked ? "NEAREST GEN" : "WORKED GEN", x, y - 37);
      }
      if (blocked) {
        ctx.strokeStyle = "rgba(248,113,113,0.95)"; ctx.lineWidth = 2.5; ctx.setLineDash([5, 3]);
        ctx.strokeRect(x - 24, y - 25, 48, 50); ctx.setLineDash([]);
        ctx.fillStyle = "rgba(127,29,29,0.92)"; ctx.fillRect(x - 24, y - 31, 48, 9);
        ctx.fillStyle = "#fecaca"; ctx.font = "bold 7px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillText("BLOCKED", x, y - 24);
      }
      if (gen.kickLocked || gen.regressionEvents >= 8) {
        ctx.fillStyle = "rgba(69,10,10,0.92)"; ctx.fillRect(x - 25, y + 27, 50, 9);
        ctx.fillStyle = "#fca5a5"; ctx.font = "bold 6px ui-monospace, monospace"; ctx.textAlign = "center";
        ctx.fillText(gen.kickLocked ? "KICK LOCKED" : "KICK LIMIT", x, y + 34);
      }
      const kicking = game.killer.action?.type === "kick_gen" && game.killer.action.genId === gen.id;
      if (kicking) {
        const p = Math.max(0, Math.min(1, game.killer.action.timer / game.killer.action.duration));
        const pulse = Math.sin(p * Math.PI * 8);
        ctx.strokeStyle = "rgba(251,191,36,0.95)"; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(x - 28, y - 23 - pulse * 3); ctx.lineTo(x - 13, y - 8); ctx.lineTo(x - 5, y - 17 - pulse * 4); ctx.stroke();
        ctx.fillStyle = "#fde68a"; ctx.font = "bold 8px ui-monospace, monospace"; ctx.textAlign = "center";
        ctx.fillText("KICKING", x, y + 43);
      }
      if (gen.repairingIds.length > 0 && !gen.repaired) {
        const spark = Math.sin(game.time * 18 + x * 0.03);
        ctx.strokeStyle = "rgba(253,230,138,0.9)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x - 9, y - 15);
        ctx.lineTo(x - 12 + spark * 3, y - 21);
        ctx.moveTo(x + 8, y - 13);
        ctx.lineTo(x + 11 - spark * 3, y - 20);
        ctx.stroke();
        ctx.fillStyle = "rgba(253,230,138,0.85)";
        ctx.fillRect(x - 13 + spark * 3, y - 23, 2, 2);
        ctx.fillRect(x + 10 - spark * 3, y - 22, 2, 2);
      }
      // body
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(x, y + 9, 17, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      // Industrial generator casing: bevelled steel, ribbed vents and a live core.
      const casing = ctx.createLinearGradient(x - 16, y - 12, x + 16, y + 12);
      casing.addColorStop(0, gen.repaired ? "#28734a" : "#77704b");
      casing.addColorStop(0.42, gen.repaired ? "#14532d" : "#454b50");
      casing.addColorStop(1, "#111827");
      ctx.fillStyle = casing; ctx.fillRect(x - 16, y - 12, 32, 24);
      ctx.strokeStyle = "rgba(226,232,240,0.65)"; ctx.lineWidth = 1.2;
      ctx.strokeRect(x - 15.5, y - 11.5, 31, 23);
      ctx.fillStyle = gen.repaired ? "#4ade80" : "#d6a52b";
      ctx.fillRect(x - 12, y - 9, 24, 3); ctx.fillRect(x - 12, y + 6, 24, 3);
      ctx.fillStyle = "rgba(2,6,23,0.9)";
      for (let vent = 0; vent < 4; vent++) ctx.fillRect(x - 10 + vent * 5, y - 3, 3, 6);
      ctx.fillStyle = gen.repaired ? "#bbf7d0" : gen.regressing ? "#f87171" : "#fde68a";
      ctx.shadowColor = gen.repaired ? "#4ade80" : "#facc15"; ctx.shadowBlur = 7;
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
      const activeSpin=gen.repaired?5:gen.repairingIds.length>0?12:gen.regressing?-4:0;
      ctx.save();ctx.translate(x,y);ctx.rotate(game.time*activeSpin);
      ctx.strokeStyle="rgba(30,39,44,.75)";ctx.lineWidth=1;
      for(let n=0;n<3;n++){const a=n*Math.PI*2/3;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(Math.cos(a)*3.2,Math.sin(a)*3.2);ctx.stroke();}
      ctx.restore();
      ctx.fillStyle = "#cbd5e1";
      for (const bx of [-12, 12]) for (const by of [-8, 8]) {
        ctx.beginPath(); ctx.arc(x + bx, y + by, 1.25, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = "#64748b"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - 13, y + 12); ctx.lineTo(x - 17, y + 17); ctx.lineTo(x - 8, y + 17);
      ctx.moveTo(x + 13, y + 12); ctx.lineTo(x + 17, y + 17); ctx.lineTo(x + 8, y + 17); ctx.stroke();
      // antenna
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 10, y - 11);
      ctx.lineTo(x + 12, y - 22);
      ctx.stroke();
      const blink = Math.sin(game.time * 6 + x) > 0;
      ctx.fillStyle = gen.repaired ? "#4ade80" : blink ? "#f87171" : "#7f1d1d";
      ctx.beginPath();
      ctx.arc(x + 12, y - 23, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // progress bar
      if (!gen.repaired) {
        const bw = 34;
        const bx = x - bw / 2;
        const by = y - 36;
        ctx.fillStyle = "rgba(2,6,14,0.82)";
        ctx.fillRect(bx - 2, by - 2, bw + 4, 8);
        ctx.fillStyle = blocked ? "#ef4444" : gen.regressing ? "#ef4444" : "#eab308";
        ctx.fillRect(bx, by, (bw * gen.progress) / 100, 4);
        // repairing indicator
        if (gen.repairingIds.length > 0) {
          ctx.fillStyle = "#fef08a";
          ctx.beginPath();
          ctx.arc(x, by - 7, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = "rgba(134,239,172,0.9)";
        ctx.font = "bold 9px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText("ONLINE", x, y - 28);
      }
      ctx.restore();
    }
  }

  _drawHooks(ctx, game, inView) {
    for (const hook of game.hooks) {
      if (!inView(hook.x, hook.y, 40)) continue;
      const x = hook.x;
      const y = hook.y;
      const occupied = !!hook.survivorId;
      ctx.save();
      if (game.mode === "survivor" && game.playerMods?.showHookAuras) {
        ctx.strokeStyle = game.killerType === "infector" ? "rgba(163,230,53,0.8)" : "rgba(248,113,113,0.78)"; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      }
      const disabled=game.time<(hook.sabotagedUntil||0);
      if (disabled) {ctx.strokeStyle="#fbbf24";ctx.lineWidth=2;ctx.setLineDash([3,3]);ctx.beginPath();ctx.arc(x,y,18,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}
      if (hook.sabotageProgress>0 && !disabled) {ctx.strokeStyle="#facc15";ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(x,y,20,-Math.PI/2,-Math.PI/2+Math.PI*2*hook.sabotageProgress);ctx.stroke();}
      const infector=game.killerType==="infector";
      const metal=ctx.createLinearGradient(x-9,y-20,x+10,y+10);
      metal.addColorStop(0,infector?"#819a62":"#9a9ca4");metal.addColorStop(.5,infector?"#405c3b":"#515966");metal.addColorStop(1,"#1a252d");
      const indicator=disabled?"#fbbf24":infector?"#b6f58b":occupied?"#ffb0b3":"#ef646c";
      ctx.fillStyle="rgba(0,0,0,.50)";ctx.beginPath();ctx.ellipse(x,y+10,15,7,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#18232c";ctx.fillRect(x-11,y+3,22,9);
      ctx.fillStyle=metal;ctx.fillRect(x-9,y+3,18,6);
      ctx.fillStyle="#b0b9b9";ctx.fillRect(x-8,y+4,16,1);
      ctx.fillStyle=metal;ctx.fillRect(x-5,y-23,10,31);
      ctx.strokeStyle="#121e25";ctx.lineWidth=1.5;ctx.strokeRect(x-5,y-23,10,31);
      ctx.fillStyle="rgba(223,232,220,.24)";ctx.fillRect(x-3,y-21,1.5,23);
      for(let n=0;n<3;n++){ctx.fillStyle=n%2?"#313a43":"#82908c";ctx.fillRect(x-5,y-13+n*7,10,2);}
      if(infector){
        for(const side of [-1,1]){
          ctx.fillStyle="#263934";ctx.fillRect(x+side*8-3,y-15,6,19);ctx.fillStyle=indicator;ctx.globalAlpha=.68+.18*Math.sin(game.time*4+side);ctx.fillRect(x+side*8-1.5,y-11,3,10);ctx.globalAlpha=1;
        }
      }
      ctx.strokeStyle=metal;ctx.lineWidth=6;ctx.lineCap="round";
      ctx.beginPath();ctx.moveTo(x,y-22);ctx.quadraticCurveTo(x+5,y-30,x+13,y-24);ctx.stroke();
      ctx.strokeStyle=disabled?"#77684e":indicator;ctx.lineWidth=1.4;
      ctx.beginPath();ctx.moveTo(x,y-23);ctx.quadraticCurveTo(x+5,y-29,x+12,y-24);ctx.stroke();
      ctx.fillStyle="#26313b";ctx.fillRect(x+9,y-24,8,6);ctx.fillStyle=indicator;ctx.fillRect(x+11,y-23,4,3);
      ctx.fillStyle=indicator;ctx.globalAlpha=occupied?.8+.2*Math.sin(game.time*8):.85;ctx.beginPath();ctx.arc(x,y-26,2.8,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
      ctx.restore();
    }
  }

  _drawTrails(ctx, game, inView) {
    if (game.mode !== "killer") return;
    for (const trail of game.trails || []) {
      if (!inView(trail.x, trail.y, 10)) continue;
      const remaining = Math.max(0, Math.min(1, (trail.expiresAt - game.time) / (trail.type === "blood" ? 8 : 5)));
      ctx.save();
      ctx.globalAlpha = remaining * 0.75;
      if (trail.type === "blood") {
        ctx.fillStyle = "#b91c1c";
        ctx.beginPath(); ctx.ellipse(trail.x, trail.y, 4, 3, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = "#fb7185";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(trail.x - 5, trail.y - 3);
        ctx.lineTo(trail.x + 4, trail.y + 2);
        ctx.moveTo(trail.x - 3, trail.y + 4);
        ctx.lineTo(trail.x + 5, trail.y - 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawTotems(ctx, game, inView) {
    for (const totem of game.totems || []) {
      if (totem.cleansed || !inView(totem.x, totem.y, 30)) continue;
      const pulse = 0.72 + Math.sin(game.time * 4 + totem.x) * 0.16;
      ctx.save();
      const x=totem.x,y=totem.y,light=totem.hex?"#fb7185":"#f7d78b";
      ctx.fillStyle="rgba(0,0,0,.43)";ctx.beginPath();ctx.ellipse(x,y+7,12,5,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#263138";ctx.beginPath();ctx.ellipse(x,y+7,11,7,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="#677477";ctx.lineWidth=1.2;ctx.stroke();
      for(let n=0;n<3;n++){ctx.fillStyle=n%2?"#838b82":"#596665";ctx.fillRect(x-8+n*2,y+2-n*5,16-n*4,5);}
      ctx.fillStyle="#293139";ctx.fillRect(x-4,y-12,8,9);
      ctx.shadowColor=light;ctx.shadowBlur=totem.hex?14:8;
      ctx.globalAlpha=pulse;ctx.fillStyle=light;ctx.beginPath();ctx.ellipse(x,y-13,3.2,5.5+Math.sin(game.time*6+x)*.7,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;ctx.shadowBlur=0;
      if(totem.cleanseProgress>0){ctx.strokeStyle="#c4e9b9";ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(x,y,15,-Math.PI/2,-Math.PI/2+Math.PI*2*totem.cleanseProgress);ctx.stroke();}
      ctx.restore();
    }
  }

  _drawLockers(ctx, game, inView) {
    for (const l of game.lockers) {
      if (!inView(l.x, l.y, 40)) continue;
      const x = l.x;
      const y = l.y;
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(x, y + 12, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      const searched = game.killer.action?.type === "open_locker" && game.killer.action.lockerId === l.id;
      const event = l.animState, ep = eventProgress(event,game.time);
      const canSeeDoor = game.mode === "survivor" || searched ||
        (dist(game.killer.x,game.killer.y,l.x,l.y)<135 && hasLOS(game.map,game.killer.x,game.killer.y,l.x,l.y));
      const opened = searched ? smooth(game.killer.action.timer/game.killer.action.duration)
        : canSeeDoor && ep<1 ? (event.type==="searched" ? 1-smooth(ep) : Math.sin(ep*Math.PI)) : 0;
      const ownLocker=game.mode==="survivor" && l.occupantId===game.playerSurvivor?.id;
      ctx.fillStyle="#101c29";ctx.fillRect(x-12,y-15,24,29);
      ctx.fillStyle="#263b4b";ctx.fillRect(x-10,y-13,20,25);
      ctx.fillStyle="#07101c";ctx.fillRect(x-8,y-11,16,23);
      const lockerPaint=ctx.createLinearGradient(x-10,y-13,x+10,y+12);
      lockerPaint.addColorStop(0,"#7499b5");lockerPaint.addColorStop(.45,"#365b78");lockerPaint.addColorStop(1,"#16293a");
      const doorWidth=9*(1-opened*.72);
      for(const side of [-1,1]){
        const hinge=x+side*9;
        const left=side===-1?hinge:hinge-doorWidth;
        ctx.fillStyle=lockerPaint;ctx.fillRect(left,y-12,doorWidth,23);
        ctx.strokeStyle="rgba(191,219,254,.48)";ctx.lineWidth=1;ctx.strokeRect(left+.5,y-11.5,Math.max(1,doorWidth-1),22);
        if(doorWidth>3){
          ctx.fillStyle="#1b3445";
          for(let n=0;n<3;n++)ctx.fillRect(left+1,y-9+n*2.7,Math.max(1,doorWidth-2),1);
          ctx.fillStyle="#bdc9cd";ctx.fillRect(side===-1?left+doorWidth-2:left+1,y+1,1.7,4);
        }
      }
      ctx.fillStyle="#95b7c9";ctx.fillRect(x-12,y-15,24,2);
      ctx.fillStyle="#182935";ctx.fillRect(x-12,y+12,24,2);
      if(ownLocker){ctx.strokeStyle="rgba(165,217,239,.80)";ctx.lineWidth=1.6;ctx.strokeRect(x-13,y-16,26,31);}
      ctx.restore();
    }
  }

  _drawPallets(ctx, game, inView) {
    for (const p of game.pallets) {
      if (!inView(p.x, p.y, 40)) continue;
      const x = p.x;
      const y = p.y;
      ctx.save();
      if (game.mode === "survivor" && game.playerMods?.showPalletAuras && p.state !== "broken" &&
          (!game.playerMods?.palletAuraRange || !game.playerSurvivor || dist(game.playerSurvivor.x, game.playerSurvivor.y, p.x, p.y) <= game.playerMods.palletAuraRange)) {
        const pulse = 0.7 + Math.sin(game.time * 5 + x) * 0.2;
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 18;
        ctx.fillStyle = `rgba(56,189,248,${0.12 * pulse})`;
        ctx.fillRect(x - 25, y - 25, 50, 50);
        ctx.strokeStyle = `rgba(125,211,252,${pulse})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(x - 25, y - 25, 50, 50);
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#e0f2fe";
        ctx.font = "bold 8px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText("PALLET", x, y - 29);
      }
      if (p.state === "broken") {
        const pTime=eventProgress(p.animState,game.time);
        const scatter=p.animState?.type==="break"?smooth(pTime):1;
        for(let n=0;n<5;n++){
          const side=n%2?1:-1;
          ctx.save();ctx.translate(x+side*(5+n*2)*scatter,y+((n%3)-1)*7*scatter);
          ctx.rotate((p.dir==="h"?0:Math.PI/2)+side*(.25+n*.22)*scatter);
          ctx.fillStyle=n%2?"#825a36":"#ae8050";ctx.fillRect(-5,-1.5,10,3);
          ctx.fillStyle="rgba(222,181,124,.46)";ctx.fillRect(-4,-1.5,6,.7);
          ctx.restore();
        }
        ctx.restore();
        continue;
      }
      if (p.state === "up") {
        // standing pallet (leaning) — thin plank across the opening
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.fillRect(x - 15, y - 2, 30, 6);
        ctx.fillStyle = "#a16207";
        if (p.dir === "h") ctx.fillRect(x - 15, y - 6, 30, 6);
        else ctx.fillRect(x - 3, y - 15, 6, 30);
        ctx.strokeStyle = "#facc15";
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 1;
        if (p.dir === "h") ctx.strokeRect(x - 15, y - 6, 30, 6);
        else ctx.strokeRect(x - 3, y - 15, 6, 30);
        ctx.globalAlpha = 1;
      } else {
        // Only the presentation rotates; collision changes immediately with the state.
        const fall=p.animState?.type==="drop"?smooth(eventProgress(p.animState,game.time)):1;
        const width=.34+.66*fall;
        const shake=p.breakProgress>0?Math.sin(game.time*27)*Math.sin(p.breakProgress*Math.PI)*1.8:0;
        ctx.save();ctx.translate(x,y);
        if(p.dir==="h")ctx.scale(1,width);else ctx.scale(width,1);
        ctx.translate(-x+shake,-y);
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.beginPath();
        ctx.ellipse(x, y + 8, 18, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        const wood = ctx.createLinearGradient(x - 18, y - 15, x + 18, y + 15);
        wood.addColorStop(0, "#d6a15d"); wood.addColorStop(0.45, "#8b572b"); wood.addColorStop(1, "#4a2c1b");
        ctx.fillStyle = wood;
        if (p.dir === "h") {
          ctx.fillRect(x - 16, y - 9, 32, 18);
          for (let i = 0; i < 3; i++) {
            const py = y - 8 + i * 7;
            ctx.fillStyle = i === 1 ? "#b8793e" : "#98602f";
            ctx.fillRect(x - 14, py, 28, 5);
            ctx.strokeStyle = "rgba(42,25,14,0.65)"; ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(x - 10, py + 2); ctx.lineTo(x - 3, py + 1); ctx.moveTo(x + 4, py + 3); ctx.lineTo(x + 11, py + 2); ctx.stroke();
          }
          ctx.fillStyle = "#475569"; ctx.fillRect(x - 12, y - 9, 3, 18); ctx.fillRect(x + 9, y - 9, 3, 18);
          ctx.fillStyle = "#cbd5e1"; ctx.fillRect(x - 11, y - 6, 1.5, 2); ctx.fillRect(x + 10, y + 4, 1.5, 2);
        } else {
          ctx.fillRect(x - 9, y - 16, 18, 32);
          for (let i = 0; i < 3; i++) {
            const px = x - 8 + i * 7;
            ctx.fillStyle = i === 1 ? "#b8793e" : "#98602f";
            ctx.fillRect(px, y - 14, 5, 28);
            ctx.strokeStyle = "rgba(42,25,14,0.65)"; ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(px + 2, y - 9); ctx.lineTo(px + 3, y - 2); ctx.moveTo(px + 1, y + 4); ctx.lineTo(px + 2, y + 10); ctx.stroke();
          }
          ctx.fillStyle = "#475569"; ctx.fillRect(x - 9, y - 12, 18, 3); ctx.fillRect(x - 9, y + 9, 18, 3);
        }
        if (p.dropFromSide) {
          ctx.fillStyle = "rgba(254,240,138,0.8)";
          if (p.dir === "h") ctx.fillRect(x - 14, p.dropFromSide === "south" ? y + 7 : y - 9, 28, 2);
          else ctx.fillRect(p.dropFromSide === "east" ? x + 7 : x - 9, y - 14, 2, 28);
        }
        ctx.strokeStyle = "#fbbf24";
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1.5;
        if (p.dir === "h") ctx.strokeRect(x - 16, y - 9, 32, 18);
        else ctx.strokeRect(x - 9, y - 16, 18, 32);
        ctx.globalAlpha = 1;
        ctx.restore();
      }
      if (p.breakProgress > 0 && p.breakProgress < 1) {
        ctx.fillStyle = "rgba(2,6,14,0.85)";
        ctx.fillRect(x - 18, y - 26, 36, 7);
        ctx.fillStyle = "#f97316";
        ctx.fillRect(x - 16, y - 24, 32 * p.breakProgress, 3);
      }
      ctx.restore();
    }
  }

  _drawTraps(ctx, game, inView) {
    if (game.traps.length === 0) return;
    const ps = game.playerSurvivor;
    for (const t of game.traps) {
      if (!inView(t.x, t.y, 30)) continue;
      if (game.mode === "survivor" && ps) {
        const d = dist(ps.x, ps.y, t.x, t.y);
        if (d > 150 || !hasLOS(game.map, ps.x, ps.y, t.x, t.y)) continue;
      }
      const x = t.x;
      const y = t.y;
      ctx.save();
      const armed=t.armTimer<=0;
      const prep=armed?1:Math.max(0,1-t.armTimer/Math.max(.001,t.armDuration||1));
      const snap=t.triggered?(t.triggeredAt==null?1:smooth((game.time-t.triggeredAt)/.13)):0;
      const spread=t.triggered?1-snap*.44:.63+prep*.37;
      ctx.fillStyle="rgba(0,0,0,.45)";ctx.beginPath();ctx.ellipse(x,y+3,14,10,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle=t.triggered?"#eabc73":armed?"#92938a":"#676b66";ctx.lineWidth=3;
      ctx.beginPath();ctx.ellipse(x,y,12,9,0,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle="#3f4848";ctx.fillRect(x-6,y-4,12,8);
      ctx.fillStyle=armed?"#e9bc61":"#89958d";ctx.fillRect(x-3,y-2,6,4);
      for(const side of [-1,1]){
        ctx.save();ctx.translate(x,y);ctx.scale(1,spread);ctx.strokeStyle=t.triggered?"#f2bd65":"#b8b9aa";ctx.lineWidth=2.2;
        ctx.beginPath();ctx.ellipse(0,0,10.8,9,0,side<0?Math.PI:0,side<0?Math.PI*2:Math.PI);ctx.stroke();
        ctx.restore();
      }
      if(armed && !t.triggered) {
        const triggerRadius = game.killerDef.ability.triggerRadius * (t.radius ? t.radius / 18 : 1);
        ctx.strokeStyle="rgba(234,191,117,.5)"; ctx.lineWidth=1; ctx.setLineDash([3,3]);
        ctx.beginPath(); ctx.arc(x,y,triggerRadius,0,Math.PI*2); ctx.stroke(); ctx.setLineDash([]);
      }
      if(t.triggered){ctx.strokeStyle="rgba(251,191,36,.65)";ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(x,y,16+snap*2,0,Math.PI*2);ctx.stroke();}
      else if(!armed){ctx.strokeStyle="#eabf75";ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,15,-Math.PI/2,-Math.PI/2+prep*Math.PI*2);ctx.stroke();}
      ctx.restore();
    }
  }

  _drawSporeProjectiles(ctx, game, inView) {
    const stream = game.sporeStream;
    const killer = game.killer;
    if (!stream && killer?.sporeWindup > 0 && inView(killer.x, killer.y, 48)) {
      const progress = Math.min(1, killer.sporeWindup / 0.45);
      const pulse = 0.6 + Math.sin(game.time * 24) * 0.25;
      ctx.save();
      ctx.strokeStyle = `rgba(190,242,100,${0.45 + progress * 0.45})`;
      ctx.lineWidth = 2 + progress * 2;
      ctx.beginPath(); ctx.arc(killer.x, killer.y, 13 + progress * 17 + pulse * 3, game.time * 5, game.time * 5 + Math.PI * (1 + progress)); ctx.stroke();
      ctx.strokeStyle = "rgba(217,249,157,0.8)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(killer.x, killer.y); ctx.lineTo(killer.x + Math.cos(killer.facing) * (10 + progress * 18), killer.y + Math.sin(killer.facing) * (10 + progress * 18)); ctx.stroke();
      ctx.fillStyle = "#d9f99d"; ctx.font = "bold 7px ui-monospace, monospace"; ctx.textAlign = "center";
      ctx.fillText("CHARGING", killer.x, killer.y - 27);
      ctx.restore();
      return;
    }
    if (!stream || !inView((stream.x1 + stream.x2) / 2, (stream.y1 + stream.y2) / 2, 230)) return;

    // Keep the effect cheap on mobile: no canvas shadows, gradients, or per-frame particle objects.
    const dx = stream.x2 - stream.x1;
    const dy = stream.y2 - stream.y1;
    const length = Math.hypot(dx, dy);
    if (length < 2) return;
    const nx = -dy / length;
    const ny = dx / length;
    const width = stream.width;
    const phase = game.time * 13;
    const segments = 7;
    const corrupt = game.time < (game.killer.corruptPurgeUntil || 0);
    const outerColor = corrupt ? "rgba(244,63,94,0.24)" : "rgba(132,204,22,0.22)";
    const innerColor = corrupt ? "rgba(251,113,133,0.68)" : "rgba(163,230,53,0.62)";
    const dropletColor = corrupt ? "#fecdd3" : "#d9f99d";
    const coreColor = corrupt ? "#fb7185" : "#84cc16";

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Uneven, pulsing body gives the spray a wet, irregular shape rather than a rigid beam.
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const wobble = Math.sin(phase + t * 9) * width * 0.22;
      const x = stream.x1 + dx * t + nx * wobble;
      const y = stream.y1 + dy * t + ny * wobble;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = outerColor;
    ctx.lineWidth = width * 2.5;
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const wobble = Math.sin(phase + t * 9) * width * 0.16;
      const x = stream.x1 + dx * t + nx * wobble;
      const y = stream.y1 + dy * t + ny * wobble;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = innerColor;
    ctx.lineWidth = width * 1.25;
    ctx.stroke();

    // A small fixed set of moving droplets; positions are calculated, not allocated.
    for (let i = 0; i < 11; i++) {
      const travel = ((game.time * (1.25 + (i % 4) * 0.18) + i * 0.137) % 1);
      const spread = Math.sin(phase * 0.7 + i * 2.4) * width * 0.72;
      const drift = Math.cos(phase + i * 1.7) * 5;
      const x = stream.x1 + dx * travel + nx * (spread + drift);
      const y = stream.y1 + dy * travel + ny * (spread + drift);
      const radius = 1.8 + (i % 3) * 0.9;
      ctx.globalAlpha = 0.48 + (i % 4) * 0.12;
      ctx.fillStyle = i % 3 === 0 ? dropletColor : coreColor;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  _drawAlerts(ctx, game) {
    if (game.mode !== "killer") return;
    for (const a of game.alerts) {
      const age = game.time - a.t;
      if (age > 2.4) continue;
      const p = age / 2.4;
      const color =
        a.type === "explosion" || a.type === "trap"
          ? "251,191,36"
          : a.type === "hit" || a.type === "hook"
            ? "248,113,113"
            : "125,211,252";
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = `rgba(${color},0.9)`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(a.x, a.y, 8 + p * 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(a.x, a.y, 4 + p * 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawSurvivors(ctx, game, inView, carriedPass = false) {
    const isKillerView = game.mode === "killer";
    const killer = game.killer;
    const mods = killer.mods || game.emptyMods;
    const ps = game.playerSurvivor;
    const time = game.time;

    for (const s of game.survivors) {
      if ((s.status === "carried") !== carriedPass) continue;
      const pose = sampleSurvivorPose(game,s);
      if (pose.kind === "hidden" || !inView(pose.x,pose.y,60)) continue;
      // Locker entry is visible only when the actor was actually seen; the
      // renderer must not expose an occupied hiding place to the opponent.
      if (isKillerView && pose.kind === "locker_enter" &&
          !(time-(s._lastSeenByKiller||-99)<.5 && hasLOS(game.map,killer.x,killer.y,pose.x,pose.y))) continue;
      let visible = true;
      if (isKillerView) {
        const seenNow = killerSight(game,killer,s);
        visible =
          game.cheats?.revealSurvivors || originalKillerAura(game,killer,s) ||
          seenNow ||
          s.status === "hooked" ||
          s.status === "downed" ||
          s.status === "carried" ||
          time < (s.pinnedUntil || 0) ||
          (mods.auraRange > 0 && dist(killer.x, killer.y, s.x, s.y) < mods.auraRange) ||
          (s.hasImplant && mods.implantAuraRangeBonus > 0 && dist(killer.x, killer.y, s.x, s.y) < mods.implantAuraRangeBonus) ||
          (mods.healingAuraRange > 0 && dist(killer.x, killer.y, s.x, s.y) < mods.healingAuraRange && (s.selfHealing || s.healingTargetId || s.healProgress > 0)) ||
          time - (s._lastSeenByKiller ?? -99) < 1.6;
        // Only actual sightings refresh the visual memory, not the memory itself.
        if (seenNow) s._lastSeenByKiller = time;
      }
      if (!visible) continue;

      const x = pose.x;
      const y = pose.y;
      if (!isKillerView && ps && s.id !== ps.id) {
        const playerMods = game.playerMods || {};
        const empathyAura = playerMods.injuredSurvivorAuraRange > 0 &&
          ["injured", "downed"].includes(s.status) &&
          dist(ps.x, ps.y, s.x, s.y) <= playerMods.injuredSurvivorAuraRange;
        const hookedTeammate = game.survivors.some((survivor) => survivor.status === "hooked");
        const kindredAura = playerMods.kindred && (ps.status === "hooked" || hookedTeammate);
        if (empathyAura || kindredAura) {
          const pulse = 0.72 + Math.sin(time * 7 + x) * 0.2;
          ctx.save();
          ctx.globalAlpha = pulse;
          ctx.strokeStyle = empathyAura ? "#fda4af" : "#f9a8d4";
          ctx.shadowColor = ctx.strokeStyle;
          ctx.shadowBlur = 20;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, 17 + Math.sin(time * 6 + y) * 2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      const auraOnly = isKillerView && (!killerSight(game, killer, s) || (originalKillerAura(game,killer,s) && !hasLOS(game.map,killer.x,killer.y,s.x,s.y))) && s.status !== "downed" && s.status !== "carried" && pose.kind!=="locker_enter" && time >= (s.pinnedUntil || 0);

      ctx.save();
      if (auraOnly) {
        // revealed aura (perk or recent sight)
        const auraPulse = 0.72 + Math.sin(time * 7 + x) * 0.2;
        ctx.globalAlpha = auraPulse;
        ctx.shadowColor = "#fb7185";
        ctx.shadowBlur = 22;
        ctx.fillStyle = "rgba(251,113,133,0.22)";
        ctx.beginPath();
        ctx.arc(x, y, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fda4af";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, 15 + Math.sin(time * 6 + y) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#fff1f2";
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      // Character shadow stays on the ground during the vault/shoulder lift.
      if (pose.kind !== "carried") {
        ctx.fillStyle = "rgba(0,0,0,0.42)";
        ctx.beginPath();
        ctx.ellipse(x, y + 6, pose.kind === "crawl" ? 15 : 12, 5, pose.angle, 0, Math.PI * 2);
        ctx.fill();
      }

      if (s.status === "hooked") {
        // Suspended pose, stage timer, and a brief placement bounce.
        ctx.save();
        drawSurvivorBody(ctx,s,pose);
        // red hook ring + timer
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.stroke();
        const total = s.hookStage === 1 ? SURVIVOR_BASE.hookStage1 : SURVIVOR_BASE.hookStage2;
        const frac = Math.max(0, Math.min(1, s.hookTimer / total));
        ctx.strokeStyle = s.hookStage >= 2 ? "#f97316" : "#facc15";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, 19, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
        ctx.stroke();
        // stage pips
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = i < s.hookStage ? "#ef4444" : "rgba(148,163,184,0.35)";
          ctx.beginPath();
          ctx.arc(x - 8 + i * 8, y - 27, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        if (s.rescueProgress > 0) {
          ctx.strokeStyle = "#22c55e";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, 23, -Math.PI / 2, -Math.PI / 2 + s.rescueProgress * Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        ctx.restore();
        continue;
      }

      if (s.status === "downed") {
        drawSurvivorBody(ctx,s,pose);
        // red pulse
        ctx.strokeStyle = `rgba(239,68,68,${0.55 + 0.35 * Math.sin(time * 6)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(x, y, 15, 10, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (s.recoverProgress > 0) {
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + s.recoverProgress * Math.PI * 2);
          ctx.stroke();
        }
        if (s.reviveProgress > 0) {
          ctx.strokeStyle = "#22c55e";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + s.reviveProgress * Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }

      // Distinct, articulated animation for locomotion and every hold/timed interaction.
      const r = s.radius;
      const target = pose.target;
      const working = !!(target || s.selfHealing || s.recovering);
      const workPulse = pose.workPulse;
      const fx = Math.cos(pose.angle), fy = Math.sin(pose.angle);
      if (s.isPlayer && ps === s) {
        ctx.strokeStyle = "rgba(248,250,252,0.85)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();ctx.arc(x,y,r+6,0,Math.PI*2);ctx.stroke();
      }
      drawSurvivorBody(ctx,s,pose);
      if (s.hasImplant) {
        ctx.strokeStyle = "rgba(163,230,53,0.98)"; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.stroke();
        const pct = Math.max(0, Math.min(1, (s.implantTimer || 0) / (s.implantMax || 1)));
        ctx.fillStyle = "rgba(2,6,14,0.9)"; ctx.fillRect(x - 14, y - r - 15, 28, 4);
        ctx.fillStyle = "#a3e635"; ctx.fillRect(x - 13, y - r - 14, 26 * pct, 2);
      }
      if (s.status === "injured") {
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, r + 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(x - 2, y - r - 8, 4, 5);
      }
      if (s.hasteUntil > time) {
        ctx.strokeStyle = "rgba(125,211,252,0.7)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, r + 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (s.healProgress > 0 && s.status === "injured") {
        ctx.strokeStyle = "#4ade80";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, r + 7, -Math.PI / 2, -Math.PI / 2 + s.healProgress * Math.PI * 2);
        ctx.stroke();
      }
      if (s.wiggle && s.status === "carried") {
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, r + 7, -Math.PI / 2, -Math.PI / 2 + s.wiggle * Math.PI * 2);
        ctx.stroke();
      }
      if (working && target && (s.healingTargetId || s.reviveTargetId || s.rescueTargetId)) {
        ctx.strokeStyle = "rgba(110,231,183,0.65)"; ctx.lineWidth=1.5;
        ctx.beginPath(); ctx.arc(x+fx*11,y+fy*11,5+Math.max(0,workPulse)*4,0,Math.PI*2); ctx.stroke();
      }
      if (pose.kind === "repair" && target && workPulse > 1.4) {
        const reach = Math.min(21,Math.hypot(target.x-x,target.y-y));
        ctx.fillStyle = "rgba(253,230,138,0.9)";
        ctx.fillRect(x+fx*reach-1,y+fy*reach-1,2,2);
      }
      if (s.isPlayer && ps === s) {
        ctx.fillStyle = "rgba(248,250,252,0.95)";
        ctx.font = "bold 8px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText("YOU", x, y - r - 8);
      } else if (isKillerView || game.mode === "survivor") {
        ctx.fillStyle = "rgba(203,213,225,0.75)";
        ctx.font = "8px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText(s.name, x, y - r - 8);
      }
      ctx.restore();
    }
  }

  _drawKiller(ctx, game) {
    const k = game.killer;
    if (!k || k.status === "dormant") return;
    const ps = game.playerSurvivor;
    if (game.mode === "survivor" && ps && !game.cheats?.revealAll) {
      const d = dist(ps.x, ps.y, k.x, k.y);
      const auraRange = game.playerSurvivor?.statusEffects?.blindness ? 0 : (game.playerMods?.survivorAuraRange || 0);
      const visionMult = (ps.status === "injured" ? (game.playerMods?.injuredVisionMult || 1) : 1) * (game.playerMods?.visionRangeMult || 1);
      const visible = originalSurvivorAura(game,ps) || d < 135 || (d < 560 * visionMult && hasLOS(game.map, ps.x, ps.y, k.x, k.y)) || d < auraRange;
      if (!visible) return;
    }
    const x = k.x;
    const y = k.y;
    const killerDistance = ps ? dist(ps.x, ps.y, x, y) : Infinity;
    const buckleUpReveal = game.mode === "survivor" && ps && !game.cheats?.revealAll && ((ps.reviveTargetId && game.playerMods?.buckleUp && (game.survivors.find((s) => s.id === ps.reviveTargetId)?.reviveProgress || 0) > 0) || game.survivors.some((s) => s.reviveTargetId === ps.id && s.mods?.buckleUp && (ps.reviveProgress || 0) > 0));
    const wiretapReveal = game.mode === "survivor" && ps && game.generators.some((gen) => game.time < (gen.wiretapUntil || 0) && dist(ps.x, ps.y, gen.x, gen.y) <= 14 * 28);
    const auraReveal = game.mode === "survivor" && ps && !ps.statusEffects?.oblivious && !ps.statusEffects?.blindness && !game.cheats?.revealAll && (originalSurvivorAura(game,ps) || buckleUpReveal || wiretapReveal || (killerDistance < (game.playerMods?.survivorAuraRange || 0) && !hasLOS(game.map, ps.x, ps.y, x, y)));
    const def = game.killerDef;
    const time = game.time;
    const pose = sampleKillerPose(game,k);
    ctx.save();
    if (k.abilityState?.type === "lunge" && k.abilityState.phase === "windup") {
      const st = k.abilityState;
      ctx.save(); ctx.translate(x,y); ctx.rotate(Math.atan2(st.dirY,st.dirX));
      ctx.strokeStyle = st.mobilityOnly ? "rgba(125,211,252,0.9)" : "rgba(251,146,60,0.95)";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0,0,24 + Math.sin(time * 30) * 3,-0.65,0.65); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(18,-8); ctx.lineTo(42,0); ctx.lineTo(18,8); ctx.stroke();
      ctx.restore();
    }
    if (auraReveal) {
      const auraPulse = 0.75 + Math.sin(time * 6) * 0.2;
      ctx.shadowColor = "#38bdf8"; ctx.shadowBlur = 24;
      ctx.fillStyle = `rgba(56,189,248,${0.2 * auraPulse})`;
      ctx.beginPath(); ctx.arc(x, y, 27, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(125,211,252,${auraPulse})`; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(x, y, 25 + Math.sin(time * 6) * 2, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#e0f2fe"; ctx.font = "bold 8px ui-monospace, monospace"; ctx.textAlign = "center";
      ctx.fillText("KILLER AURA", x, y - 31);
    }

    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.beginPath();
    ctx.ellipse(x, y + 9, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Visible player strike hurtbox: slightly enlarged to match the forgiving survivor-circle overlap test.
    if (k.isPlayer && (k.attack.phase === "ready" || k.attack.phase === "windup") && !k.carryingId) {
      const attackFacing = k.attack.phase === "windup" ? Math.atan2(k.attack.dirY, k.attack.dirX) : k.facing;
      const hurtRadius = def.attackRange + (game.cheats?.longReach ? 44 : 28);
      const halfArc = def.attackArc / 2 + (game.cheats?.longReach ? 0.38 : 0.24);
      ctx.strokeStyle = "rgba(248,113,113,0.72)";
      ctx.fillStyle = "rgba(248,113,113,0.13)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, hurtRadius, attackFacing - halfArc, attackFacing + halfArc);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(254,202,202,0.85)";
      ctx.fill();
    }

    if (k.abilityState && k.abilityState.type === "veil") { ctx.globalAlpha = 0.32; }

    // lunge trail
    if (k.abilityState && k.abilityState.type === "lunge" && k.abilityState.phase === "dash") {
      ctx.fillStyle = k.abilityState.mobilityOnly ? "rgba(125,211,252,0.28)" : "rgba(229,72,77,0.28)";
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(x - k.abilityState.dirX * i * 10, y - k.abilityState.dirY * i * 10, 12 - i * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Each killer's original silhouette and all poses share the same animation clock.
    const r = k.radius;
    drawKillerBody(ctx,k,pose);
    if (pose.kind === "attack_recover" && pose.progress < .20 && k.attack.recoveryKind !== "mobility") {
      const fade = 1-pose.progress/.20;
      const dir = Math.atan2(k.attack.dirY,k.attack.dirX);
      ctx.strokeStyle = `rgba(255,196,146,${fade*.64})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();ctx.arc(x,y,r+12,dir-.8,dir+.8);ctx.stroke();
    }

    // attack windup
    if (k.attack.phase === "windup") {
      ctx.strokeStyle = "rgba(248,113,113,0.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r + 6, Math.atan2(k.attack.dirY, k.attack.dirX) - def.attackArc / 2, Math.atan2(k.attack.dirY, k.attack.dirX) + def.attackArc / 2);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;

    // stun
    if (k.status === "stunned") {
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        const a = time * 6 + (i / 3) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * 17, y - 14 + Math.sin(a) * 4, 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#fde68a";
      ctx.font = "bold 9px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText("STUNNED", x, y - 26);
    }

    // action progress ring
    if (k.action) {
      const p = Math.min(1, k.action.timer / k.action.duration);
      ctx.strokeStyle = "rgba(2,6,14,0.8)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, r + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = k.action?.type === "hook" ? "#fda4af" : "#f97316";
      ctx.beginPath();
      ctx.arc(x, y, r + 10, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
      ctx.stroke();
    }

    // ability / killer label for player
    if (k.isPlayer) {
      ctx.strokeStyle = "rgba(249,115,22,0.75)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawParticles(ctx, game) {
    for (const p of game.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  _drawSkillCheck(ctx, sc, w, h) {
    const cx = w / 2;
    const cy = h * 0.4;
    const R = Math.max(34, Math.min(58, h * 0.12));
    const needle = (sc.elapsed / sc.duration) * Math.PI * 2;
    ctx.save();
    // backdrop
    ctx.fillStyle = "rgba(2,6,14,0.62)";
    ctx.beginPath();
    ctx.arc(cx, cy, R + 16, 0, Math.PI * 2);
    ctx.fill();
    // ring
    ctx.strokeStyle = "rgba(148,163,184,0.35)";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    // success zone
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy, R, sc.zoneStart, sc.zoneStart + sc.zoneWidth);
    ctx.stroke();
    // gold bonus zone nested inside the normal success zone
    if (sc.bonusZoneWidth > 0) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(cx, cy, R, sc.zoneStart + sc.bonusZoneStart, sc.zoneStart + sc.bonusZoneStart + sc.bonusZoneWidth);
      ctx.stroke();
    }
    // zone glow
    ctx.strokeStyle = "rgba(134,239,172,0.55)";
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(cx, cy, R, sc.zoneStart, sc.zoneStart + sc.zoneWidth);
    ctx.stroke();
    // needle
    const nx = cx + Math.cos(needle) * (R + 10);
    const ny = cy + Math.sin(needle) * (R + 10);
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(needle) * (R - 14), cy + Math.sin(needle) * (R - 14));
    ctx.lineTo(nx, ny);
    ctx.stroke();
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(nx, ny, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // hint
    const pulse = 0.7 + 0.3 * Math.sin(Date.now() / 110);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = "#fef9c3";
    ctx.font = "bold 13px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText("TAP INTERACT!", cx, cy + R + 38);
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}