// Canvas 2D renderer for NIGHTFALL: THE LAST CIRCUIT
import { TILE, MAP_W, MAP_H, WORLD_W, WORLD_H, COLORS, SURVIVOR_BASE } from "./config";
import { T_FLOOR, T_WALL, T_WINDOW, T_CRATE, T_GATE, hasLOS } from "./navigation";
import { dist, killerSight } from "./interactions";
import { originalKillerAura, originalSurvivorAura } from "./originalPerks.js";

// Original tile materials are generated once into the existing static map cache.
const ARENA_MATERIALS = {
  "nightfall-overgrowth": { floor:["#23332c","#1c2b26","#23372c","#26392d"], wall:["#596557","#394b42","#293930"], cap:"#71816c", detail:"#82966a", type:"moss" },
  "nightfall-broken-circuit": { floor:["#323a42","#292f37","#303941","#252d35"], wall:["#647582","#3a4c58","#2c3946"], cap:"#768995", detail:"#a8b0aa", type:"metal" },
  "nightfall-hollow-grounds": { floor:["#303238","#292b31","#272d30","#36383d"], wall:["#6b7078","#444b54","#34383f"], cap:"#7c8085", detail:"#969a9c", type:"stone" },
  "nightfall-mothers-dwelling": { floor:["#392f28","#342a24","#3d322b","#302a24"], wall:["#79695a","#504437","#383029"], cap:"#8c7761", detail:"#ab987a", type:"wood" },
};
const materialHash = (x,y,n=0) => ((Math.imul(x+17,73856093)^Math.imul(y+31,19349663)^Math.imul(n+3,83492791))>>>0);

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
          const hash = (tx * 7 + ty * 13 + ((tx * ty) % 5)) % 4;
          g.fillStyle = material.floor[hash];
          g.fillRect(px, py, TILE, TILE);
          g.strokeStyle = "rgba(148,163,184,0.045)";
          g.lineWidth = 1;
          g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
          // Procedural grit, hairline seams and worn floor scuffs.
          g.fillStyle = "rgba(148,163,184,0.10)";
          for (let n = 0; n < 4; n++) {
            const sx = px + 4 + ((tx * 17 + ty * 11 + n * 13) % 25);
            const sy = py + 4 + ((ty * 19 + tx * 7 + n * 9) % 25);
            g.fillRect(sx, sy, 2 + (n % 2) * 2, 1);
          }
          g.strokeStyle = "rgba(0,0,0,0.16)";
          g.beginPath();
          g.moveTo(px + 5, py + 26 + hash); g.lineTo(px + 11, py + 24 + hash);
          g.moveTo(px + 19, py + 7,); g.lineTo(px + 25, py + 9);
          g.stroke();
          // Distinct ground material without adding visual noise to interactable silhouettes.
          g.save();
          g.globalAlpha = material.type === "moss" ? 0.22 : 0.17;
          g.fillStyle = material.detail;
          for (let n=0;n<5;n++) {
            const h=materialHash(tx,ty,n),sx=px+2+h%27,sy=py+2+(h>>>8)%27;
            if (material.type === "moss") { g.beginPath(); g.ellipse(sx,sy,2+(h%3),1+(h%2),h%6,0,Math.PI*2); g.fill(); }
            else if (material.type === "metal") { g.fillRect(sx,sy,4+(h%4),1); }
            else if (material.type === "stone") { g.fillRect(sx,sy,1+(h%3),1+(h%2)); }
            else { g.fillRect(sx,sy,5+(h%5),1); }
          }
          g.restore();
          if (hash === 3) {
            g.fillStyle = "rgba(0,0,0,0.22)";
            g.fillRect(px + 8, py + 10, 14, 2);
            g.fillRect(px + 12, py + 20, 10, 1);
          }
        }
      }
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
        g.fillStyle = "rgba(115,145,91,0.22)"; g.beginPath(); g.ellipse(-5, -11, 8, 5, -0.3, 0, Math.PI * 2); g.fill();
      } else if (item.type === "grave") {
        g.fillStyle = "#374151"; g.fillRect(-8, -9, 16, 18); g.fillStyle = "#64748b"; g.fillRect(-7, -8, 14, 3);
        g.fillStyle = "#1f2937"; g.fillRect(-1, -5, 2, 9); g.fillRect(-4, -2, 8, 2);
      } else if (item.type === "barrel") {
        g.fillStyle = "#374151"; g.fillRect(-7, -10, 14, 19); g.fillStyle = "#64748b"; g.fillRect(-7, -8, 14, 3); g.fillRect(-7, 4, 14, 3);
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
          const above = map.tileAt(tx, ty - 1);
          g.fillStyle = material.wall[2];
          g.fillRect(px, py, TILE, TILE);
          const stone = g.createLinearGradient(px, py, px + TILE, py + TILE);
          stone.addColorStop(0, material.wall[0]); stone.addColorStop(0.48, material.wall[1]); stone.addColorStop(1, material.wall[2]);
          g.fillStyle = stone;
          g.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
          g.fillStyle = "rgba(226,232,240,0.09)";
          g.fillRect(px + 4, py + 4, TILE - 8, 2);
          g.fillStyle = "rgba(2,6,23,0.22)";
          g.fillRect(px + 4, py + TILE - 6, TILE - 8, 2);
          g.strokeStyle = "rgba(5,10,20,0.35)"; g.lineWidth = 1;
          g.beginPath();
          g.moveTo(px + 8, py + 10); g.lineTo(px + 12, py + 15); g.lineTo(px + 10, py + 20);
          g.moveTo(px + 23, py + 5); g.lineTo(px + 20, py + 10);
          g.stroke();
          // Surface detail: boards, bolted panels, or staggered masonry.
          g.save(); g.strokeStyle = "rgba(2,6,14,0.36)"; g.lineWidth=1;
          if (material.type === "wood") {
            for (const yy of [8,16,24]) { g.beginPath(); g.moveTo(px+2,py+yy); g.lineTo(px+TILE-2,py+yy); g.stroke(); }
            g.strokeStyle="rgba(226,209,185,0.12)"; g.beginPath(); g.moveTo(px+4,py+13); g.lineTo(px+23,py+13); g.stroke();
          } else if (material.type === "metal") {
            g.strokeRect(px+5,py+5,TILE-10,TILE-10); g.fillStyle=material.cap;
            for(const xx of [5,TILE-6])for(const yy of [5,TILE-6])g.fillRect(px+xx,py+yy,2,2);
          } else {
            for(const yy of [11,21]) {g.beginPath();g.moveTo(px+2,py+yy);g.lineTo(px+TILE-2,py+yy);g.stroke();}
            for(const [xx,yy] of [[12,3],[20,11],[10,21]]){g.beginPath();g.moveTo(px+xx,py+yy);g.lineTo(px+xx,py+Math.min(TILE-2,yy+9));g.stroke();}
            if(material.type==="moss" && materialHash(tx,ty)%3===0){g.fillStyle="rgba(119,147,79,0.30)";g.fillRect(px+4,py+TILE-8,15,4);}
          }
          g.restore();
          if (above !== T_WALL) {
            g.fillStyle = material.cap;
            g.fillRect(px, py, TILE, 9);
            g.fillStyle = "rgba(255,255,255,0.09)";
            g.fillRect(px, py, TILE, 2);
          }
          g.strokeStyle = "rgba(8,12,22,0.55)";
          g.lineWidth = 1;
          g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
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
          g.fillStyle = "#0e1728";
          g.fillRect(px, py, TILE, TILE);
          g.fillStyle = "rgba(0,0,0,0.4)";
          g.fillRect(px + 3, py + TILE - 4, TILE - 6, 6);
          g.fillStyle = "#4a3826";
          g.fillRect(px + 3, py + 4, TILE - 6, TILE - 8);
          g.fillStyle = "#6b5136";
          g.fillRect(px + 3, py + 4, TILE - 6, 8);
          g.strokeStyle = "#2a1f14";
          g.lineWidth = 2;
          g.strokeRect(px + 3, py + 4, TILE - 6, TILE - 8);
          g.beginPath();
          g.moveTo(px + 4, py + 12);
          g.lineTo(px + TILE - 4, py + TILE - 5);
          g.moveTo(px + TILE - 4, py + 12);
          g.lineTo(px + 4, py + TILE - 5);
          g.stroke();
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
    const viewW = w / scale;
    const viewH = h / scale;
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
      
          // static map
          ctx.drawImage(this.bg, 0, 0);
      
          const viewLeft = cam.x - viewW / 2 - 40;
          const viewRight = cam.x + viewW / 2 + 40;
          const viewTop = cam.y - viewH / 2 - 40;
          const viewBottom = cam.y + viewH / 2 + 40;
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
    ctx.strokeStyle = "#bbf7d0"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 13, y); ctx.lineTo(x + 13, y); ctx.moveTo(x, y - 8); ctx.lineTo(x, y + 8); ctx.stroke();
    if (closeAction) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-closeProgress * Math.PI * 0.48);
      ctx.fillStyle = "rgba(15,23,42,0.92)";
      ctx.fillRect(-20, -13, 40, 26);
      ctx.strokeStyle = "#fda4af"; ctx.lineWidth = 2; ctx.strokeRect(-20, -13, 40, 26);
      ctx.restore();
      ctx.fillStyle = "#fecdd3"; ctx.font = "bold 8px ui-monospace, monospace"; ctx.textAlign = "center";
      ctx.fillText("CLOSING", x, y + 31);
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
      ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fillRect(x - 13, y - 13, 26, 26);
      ctx.fillStyle = corrupted ? "#3b1d2b" : "#263d2b"; ctx.fillRect(x - 11, y - 15, 22, 27);
      ctx.fillStyle = corrupted ? "#fb7185" : "#84cc16"; ctx.fillRect(x - 8, y - 12, 16, 5);
      ctx.strokeStyle = corrupted ? "#fda4af" : "#bef264"; ctx.lineWidth = 1.5; ctx.strokeRect(x - 11, y - 15, 22, 27);
      ctx.fillStyle = corrupted ? "#fecdd3" : "#d9f99d"; ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.fillStyle = corrupted ? "#fb7185" : "#a3e635"; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "center";
      ctx.fillText(corrupted ? "CORRUPT" : "CURE", x, y + 21);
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
      ctx.fillRect(px, py, gw, gh);
      if (g.open) {
        ctx.fillStyle = "rgba(34,197,94,0.28)";
        ctx.fillRect(px + 3, py + 3, gw - 6, gh - 6);
        ctx.fillStyle = "#22c55e";
        const out = g.side === "left" ? -1 : 1;
        const ax = g.side === "left" ? 66 : WORLD_W - 66;
        const ay = g.y;
        ctx.beginPath();
        ctx.moveTo(ax + out * 13, ay);
        ctx.lineTo(ax - out * 9, ay - 12);
        ctx.lineTo(ax - out * 9, ay + 12);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = g.powered ? "#22c55e" : COLORS.gate;
        for (let i = 0; i < 3; i++) {
          const bx = g.side === "left" ? px + 8 + i * 7 : px + 4 + i * 7;
          ctx.globalAlpha = g.powered ? 0.85 : 0.6;
          ctx.fillRect(bx, py + 3, 3, gh - 6);
        }
        ctx.globalAlpha = 1;
        if (g.powered) {
          ctx.strokeStyle = "rgba(34,197,94,0.6)";
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 1, py + 1, gw - 2, gh - 2);
        }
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
      if (game.killerType === "infector") {
        ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.beginPath(); ctx.ellipse(x, y + 9, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#263d16"; ctx.fillRect(x - 10, y - 18, 20, 28);
        ctx.fillStyle = "#65a30d"; ctx.fillRect(x - 7, y - 15, 14, 22);
        ctx.fillStyle = "#d9f99d"; ctx.fillRect(x - 4, y - 11, 8, 4);
        ctx.strokeStyle = "#a3e635"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x, y - 27); ctx.stroke();
        ctx.fillStyle = "#bef264"; ctx.beginPath(); ctx.arc(x, y - 29, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#d9f99d"; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillText("HOOK", x, y + 20);
        ctx.restore();
        continue;
      }
      // base
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(x, y + 8, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = occupied ? "#f87171" : "#7f1d1d";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y + 8);
      ctx.lineTo(x, y - 20);
      ctx.quadraticCurveTo(x + 1, y - 30, x + 11, y - 26);
      ctx.stroke();
      ctx.fillStyle = occupied ? "#f87171" : "#ef4444";
      ctx.beginPath();
      ctx.arc(x + 11, y - 25, 3, 0, Math.PI * 2);
      ctx.fill();
      if (!occupied) {
        ctx.strokeStyle = "rgba(239,68,68,0.45)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x + 10, y - 20, 5, -0.4, Math.PI * 1.1);
        ctx.stroke();
      }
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
      ctx.shadowColor = totem.hex ? "#fb7185" : "#fbbf24";
      ctx.shadowBlur = totem.hex ? 18 : 10;
      ctx.fillStyle = totem.hex ? "rgba(127,29,29,0.95)" : "rgba(120,82,30,0.9)";
      ctx.beginPath();
      ctx.moveTo(totem.x, totem.y + 10);
      ctx.lineTo(totem.x - 9, totem.y - 6);
      ctx.lineTo(totem.x, totem.y - 17);
      ctx.lineTo(totem.x + 9, totem.y - 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = totem.hex ? `rgba(251,113,133,${pulse})` : `rgba(253,230,138,${pulse})`;
      ctx.lineWidth = 2;
      ctx.stroke();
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
      ctx.fillStyle = "#172554";
      ctx.fillRect(x - 11, y - 14, 22, 27);
      const lockerPaint = ctx.createLinearGradient(x - 10, y - 13, x + 10, y + 12);
      lockerPaint.addColorStop(0, l.occupantId ? "#60a5fa" : "#3b82f6");
      lockerPaint.addColorStop(0.5, l.occupantId ? "#1d4ed8" : "#1e40af");
      lockerPaint.addColorStop(1, "#0f172a");
      ctx.fillStyle = lockerPaint; ctx.fillRect(x - 9, y - 12, 18, 23);
      ctx.fillStyle = "rgba(219,234,254,0.25)"; ctx.fillRect(x - 7, y - 10, 2, 18);
      ctx.fillStyle = "rgba(2,6,23,0.28)"; ctx.fillRect(x + 5, y - 10, 2, 18);
      ctx.strokeStyle = "#0b1220";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y - 12);
      ctx.lineTo(x, y + 11);
      ctx.stroke();
      ctx.strokeStyle = "rgba(191,219,254,0.65)"; ctx.lineWidth = 1;
      ctx.strokeRect(x - 11, y - 14, 22, 27);
      ctx.fillStyle = "#bfdbfe";
      ctx.fillRect(x - 5, y - 1, 2, 4);
      ctx.fillRect(x + 3, y - 1, 2, 4);
      if (l.occupantId) {
        ctx.strokeStyle = "rgba(191,219,254,0.55)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x - 12, y - 15, 24, 29);
      }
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
        ctx.fillStyle = "rgba(120,83,40,0.6)";
        ctx.fillRect(x - 12, y - 3, 8, 3);
        ctx.fillRect(x + 2, y + 4, 9, 3);
        ctx.fillRect(x - 3, y + 8, 5, 2);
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
        // dropped pallet blocks the tile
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
      if (t.triggered) {
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#fde68a";
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8);
          ctx.lineTo(x + Math.cos(a) * 16, y + Math.sin(a) * 16);
          ctx.lineTo(x + Math.cos(a + 0.4) * 9, y + Math.sin(a + 0.4) * 9);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        const armed = t.armTimer <= 0;
        ctx.globalAlpha = armed ? 0.95 : 0.5;
        ctx.strokeStyle = armed ? "#f59e0b" : "#78716c";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = armed ? "#fbbf24" : "#a8a29e";
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.3;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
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

  _drawSurvivors(ctx, game, inView) {
    const isKillerView = game.mode === "killer";
    const killer = game.killer;
    const mods = killer.mods || game.emptyMods;
    const ps = game.playerSurvivor;
    const time = game.time;

    for (const s of game.survivors) {
      if (s.status === "escaped" || s.status === "sacrificed") continue;
      if (s.inLockerId) continue;
      if (!inView(s.x, s.y, 60)) continue;

      let visible = true;
      if (isKillerView) {
        visible =
          game.cheats?.revealSurvivors ||
          killerSight(game, killer, s) ||
          s.status === "hooked" ||
          s.status === "downed" ||
          s.status === "carried" ||
          time < (s.pinnedUntil || 0) ||
          (mods.auraRange > 0 && dist(killer.x, killer.y, s.x, s.y) < mods.auraRange) ||
          (s.hasImplant && mods.implantAuraRangeBonus > 0 && dist(killer.x, killer.y, s.x, s.y) < mods.implantAuraRangeBonus) ||
          (mods.healingAuraRange > 0 && dist(killer.x, killer.y, s.x, s.y) < mods.healingAuraRange && (s.selfHealing || s.healingTargetId || s.healProgress > 0)) ||
          time - (s._lastSeenByKiller || -99) < 1.6;
        if (visible) s._lastSeenByKiller = time;
      }
      if (!visible) continue;

      const x = s.x;
      const y = s.y;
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
      const auraOnly = isKillerView && (!killerSight(game, killer, s) || (originalKillerAura(game,killer,s) && !hasLOS(game.map,killer.x,killer.y,s.x,s.y))) && s.status !== "downed" && s.status !== "carried" && time >= (s.pinnedUntil || 0);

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

      // shadow
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(x, y + 7, 10, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      if (s.status === "hooked") {
        // hanging body
        const hookProgress = s.hookAnimationUntil > time ? 1 - (s.hookAnimationUntil - time) / 0.85 : 1;
        const hookBounce = s.hookAnimationUntil > time ? Math.sin(hookProgress * Math.PI) * 7 : 0;
        const sway = Math.sin(time * 3 + x) * 2;
        ctx.save();
        if (s.hookAnimationUntil > time) {
          ctx.globalAlpha = 0.7 + hookProgress * 0.3;
          ctx.strokeStyle = "#fda4af"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x + 4, y + 2 - hookBounce, 17 + hookProgress * 4, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.fillStyle = "#0b1220";
        ctx.beginPath();
        ctx.arc(x + 4 + sway, y + 2 - hookBounce, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(x + 4 + sway, y + 2 - hookBounce, 7.5, 0, Math.PI * 2);
        ctx.fill();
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
        ctx.fillStyle = "#0b1220";
        ctx.beginPath();
        ctx.ellipse(x, y, 12, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.ellipse(x, y, 10, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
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

      // healthy / injured / carried / vaulting
      const r = s.radius;
      const moving = Math.hypot(s.vx || 0, s.vy || 0) > 8;
      const gait = moving ? Math.sin(time * 15 + (s.x + s.y) * 0.02) : Math.sin(time * 2) * 0.08;
      const target = s.repairTargetId ? game.generators.find(g=>g.id===s.repairTargetId)
        : s.healingTargetId || s.reviveTargetId || s.rescueTargetId ? game.survivors.find(v=>v.id===(s.healingTargetId || s.reviveTargetId || s.rescueTargetId))
        : s.openingGateId ? game.gates.find(g=>g.id===s.openingGateId)
        : s.totemTargetId ? game.totems.find(g=>g.id===s.totemTargetId)
        : s.sabotageTargetId ? game.hooks.find(g=>g.id===s.sabotageTargetId) : null;
      const working = !!(target || s.selfHealing || s.recovering);
      const workPulse = Math.sin(time * (s.repairTargetId ? 17 : 9));
      const armReach = working ? 0.8 + workPulse*0.24 : 0.45;
      const visualFacing = target ? Math.atan2(target.y-y,target.x-x) : s.facing || 0;
      const fx = Math.cos(visualFacing);
      const fy = Math.sin(visualFacing);
      const sideX = -fy;
      const sideY = fx;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(8,15,28,0.95)";
      ctx.lineWidth = 3.5;
      for (const side of [-1, 1]) {
        const swing = moving && !working ? gait * 5 * side : 0;
        ctx.beginPath();
        ctx.moveTo(x + sideX * 4, y + sideY * 4);
        ctx.lineTo(x - fx * 3 + sideX * (8 + swing), y - fy * 3 + sideY * (8 + swing));
        ctx.stroke();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        ctx.moveTo(x + fx * 3 + sideX * side * 5, y + fy * 3 + sideY * side * 5);
        const workReach = working ? workPulse * side * 2 : 0;
        ctx.lineTo(x + fx * (7 + armReach * 5 + workReach) + sideX * side * (9 + gait * 2), y + fy * (7 + armReach * 5 + workReach) + sideY * side * (9 + gait * 2));
        ctx.stroke();
        ctx.strokeStyle = "rgba(8,15,28,0.95)";
        ctx.lineWidth = 3.5;
      }
      if (s.isPlayer && ps === s) {
        ctx.strokeStyle = "rgba(248,250,252,0.85)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, r + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#0b1220";
      ctx.beginPath();
      ctx.arc(x, y, r + 1.5, 0, Math.PI * 2);
      ctx.fill();
      const outfit = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r * 1.25);
      outfit.addColorStop(0, s.color || "#94a3b8");
      outfit.addColorStop(0.72, s.color || "#64748b");
      outfit.addColorStop(1, "#1e293b");
      ctx.fillStyle = outfit;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      // jacket seam, shoulder panels and a small head/hood highlight give each pawn depth.
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r - 0.5, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = "rgba(241,245,249,0.34)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x - fx * r * 0.55 - fy * 2, y - fy * r * 0.55 + fx * 2);
      ctx.lineTo(x + fx * r * 0.55 - fy * 2, y + fy * r * 0.55 + fx * 2); ctx.stroke();
      ctx.fillStyle = "rgba(15,23,42,0.32)";
      ctx.beginPath(); ctx.ellipse(x - fx * 3, y - fy * 3, 3, 5, s.facing || 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.beginPath(); ctx.ellipse(x - fx * 3 - fy * 2, y - fy * 3 + fx * 2, 2, 3, s.facing || 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // facing nose (direction vectors were also used for the limb animation above)
      ctx.fillStyle = "#0b1220";
      ctx.beginPath();
      ctx.moveTo(x + fx * (r + 4), y + fy * (r + 4));
      ctx.lineTo(x + fx * (r - 2) - fy * 4, y + fy * (r - 2) + fx * 4);
      ctx.lineTo(x + fx * (r - 2) + fy * 4, y + fy * (r - 2) - fx * 4);
      ctx.closePath();
      ctx.fill();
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
      if (s.repairTargetId) {
        const gen = game.generators.find((g) => g.id === s.repairTargetId);
        if (gen) {
          ctx.strokeStyle = "rgba(234,179,8,0.55)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(gen.x, gen.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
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
    const fx = Math.cos(k.facing);
    const fy = Math.sin(k.facing);
    const px = -fy;
    const py = fx;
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
    if (k.abilityState?.type === "lunge" && k.abilityState.phase === "dash") {
      const dashAngle = Math.atan2(k.abilityState.dirY, k.abilityState.dirX);
      const lean = Math.atan2(Math.sin(dashAngle - (k.facing || 0)), Math.cos(dashAngle - (k.facing || 0)));
      ctx.translate(x, y);
      ctx.rotate(Math.max(-0.28, Math.min(0.28, lean + 0.18)));
      ctx.translate(-x, -y);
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

    // body
    const r = k.radius;
    const attackWindup = k.attack.phase === "windup";
    const attackPulse = attackWindup ? Math.sin(time * 34) : Math.sin(time * 3) * 0.08;
    // Layered dark silhouette with a directional mantle and luminous core.
    ctx.fillStyle = "#02040a";
    ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.fill();
    const killerSkin = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, r + 2);
    killerSkin.addColorStop(0, "#64748b"); killerSkin.addColorStop(0.28, k.color || def.color || "#7f1d1d");
    killerSkin.addColorStop(1, "#090d17");
    ctx.fillStyle = killerSkin; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(248,113,113,0.55)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, r - 2, Math.PI * 0.12, Math.PI * 0.88); ctx.stroke();
    // Ragged shoulder/mantle points make the killer read as a distinct, heavier silhouette.
    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.moveTo(x - fx * 5 + px * 5, y - fy * 5 + py * 5);
    ctx.lineTo(x - fx * 15 + px * 13, y - fy * 15 + py * 13);
    ctx.lineTo(x - fx * 11, y - fy * 11);
    ctx.lineTo(x - fx * 15 - px * 13, y - fy * 15 - py * 13);
    ctx.lineTo(x - fx * 5 - px * 5, y - fy * 5 - py * 5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = attackWindup ? "#fecaca" : "#fca5a5";
    ctx.shadowColor = "#ef4444"; ctx.shadowBlur = attackWindup ? 12 : 5;
    ctx.beginPath(); ctx.arc(x + fx * 3, y + fy * 3, 2.4, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;

    // eyes
    ctx.fillStyle = "#fff7ed";
    ctx.beginPath();
    ctx.arc(x + fx * 6 + px * 4, y + fy * 6 + py * 4, 2, 0, Math.PI * 2);
    ctx.arc(x + fx * 6 - px * 4, y + fy * 6 - py * 4, 2, 0, Math.PI * 2);
    ctx.fill();

    // animated weapon / claw: winds back then sweeps forward during the strike
    const hookAction = k.action?.type === "hook";
    const hookTarget = hookAction ? game.survivors.find((s) => s.id === k.action.survivorId) : null;
    const hookProgress = hookAction ? Math.max(0, Math.min(1, k.action.timer / k.action.duration)) : 0;
    const clawReach = hookAction ? 23 + Math.sin(hookProgress * Math.PI) * 15 : attackWindup ? 19 + Math.max(0, attackPulse) * 13 : 17 + Math.sin(time * 5) * 1.5;
    const clawSide = hookAction ? Math.sin(hookProgress * Math.PI) * 10 : attackWindup ? attackPulse * 8 : Math.sin(time * 4) * 2;
    ctx.strokeStyle = hookAction ? "#fda4af" : "#fca5a5";
    ctx.lineWidth = hookAction ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(x + fx * 7 + px * 3, y + fy * 7 + py * 3);
    ctx.lineTo(x + fx * clawReach + px * clawSide, y + fy * clawReach + py * clawSide);
    ctx.stroke();
    if (hookAction && hookTarget) {
      ctx.strokeStyle = "rgba(251,113,133,0.45)"; ctx.lineWidth = 2; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x + fx * clawReach, y + fy * clawReach); ctx.lineTo(hookTarget.x, hookTarget.y - 12); ctx.stroke(); ctx.setLineDash([]);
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
      ctx.strokeStyle = "#f97316";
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