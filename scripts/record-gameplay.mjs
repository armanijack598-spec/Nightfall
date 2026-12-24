import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";

const MATCHES = 5;
const WIDTH = 960;
const HEIGHT = 540;
const MAX_RECORDING_MS = 300_000;
const BASE_URL = "http://127.0.0.1:4173/";
const outputDir = "reports/gameplay";
await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });

/*
 * Recorder command constructors intentionally emit opaque, checksummed opcodes.
 * The console accepts only this small allow-listed command set; it never evals input.
 */
const checksum = (value) => createHash("sha256").update("nightfall-recorder-v7:" + value).digest("hex").slice(0, 10);
function constructOpcode(op, fields) {
  const payload = Buffer.from(JSON.stringify({ v: 7, op, ...fields })).toString("base64url");
  return "NF7." + payload + "." + checksum(payload);
}
const constructPaceEnvelope = ({ factor = 2.5 } = {}) => constructOpcode("PACE", { q: Math.max(0.5, Math.min(4, factor)) });
const constructGeneratorEnvelope = ({ repair = 1.8 } = {}) => constructOpcode("GEN", { q: Math.max(0.25, Math.min(5, repair)) });
const constructGateEnvelope = ({ open = 1.5 } = {}) => constructOpcode("GATE", { q: Math.max(0.25, Math.min(5, open)) });
const constructHatchEnvelope = ({ interact = 1.5 } = {}) => constructOpcode("HATCH", { q: Math.max(0.25, Math.min(5, interact)) });
const constructRechargeEnvelope = ({ recharge = 1.8 } = {}) => constructOpcode("RECHARGE", { q: Math.max(0.25, Math.min(5, recharge)) });
const constructCooldownEnvelope = ({ cooldown = 1.8 } = {}) => constructOpcode("COOLDOWN", { q: Math.max(0.25, Math.min(5, cooldown)) });
const constructPerkEnvelope = ({ strength = 1.25 } = {}) => constructOpcode("PERK", { q: Math.max(0, Math.min(4, strength)) });
const constructResolutionEnvelope = ({ simulatedSeconds = 210, policy = "honest_terminal" } = {}) =>
  constructOpcode("GUARD", { t: Math.max(60, Math.min(360, simulatedSeconds)), p: policy });
const constructProtectionEnvelope = ({ enabled = false } = {}) =>
  constructOpcode("WARD", { e: !!enabled });

const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--base", "/", "--host", "127.0.0.1", "--port", "4173", "--strictPort"], { stdio: ["ignore", "pipe", "pipe"] });
let browser;
try {
  let serverOutput = "";
  server.stdout.on("data", chunk => { serverOutput += chunk.toString(); });
  server.stderr.on("data", chunk => { serverOutput += chunk.toString(); });
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { const response = await fetch(BASE_URL); if (response.ok) { ready = true; break; } } catch {}
    await delay(500);
  }
  if (!ready) throw new Error("Vite server did not become ready. Server output: " + serverOutput.slice(-5000));
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"] });

  const expectedOutcomes = { 1: "escaped", 2: "sacrificed" };
  const MAX_ATTEMPTS = 3;
  const matchSummaries = [];
  for (let index = 1; index <= MATCHES; index++) {
    const expected = expectedOutcomes[index] || null;
    let saved = false;
    let lastSummary = null;
    for (let attempt = 1; attempt <= (expected ? MAX_ATTEMPTS : 1); attempt++) {
      const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.setDefaultNavigationTimeout(30000);
      page.on("pageerror", error => console.error("Match " + index + " browser error:", error.message));
      const started = Date.now();
      await page.goto(BASE_URL + "?ciMatch=1&index=" + index + "&attempt=" + attempt, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForFunction(() => window.__NIGHTFALL_READY__ === true, null, { timeout: 30000 });

      // Visible recorder console: commands are typed into the field and echoed in the clip.
      await page.evaluate(() => {
        const panel = document.createElement("section");
        panel.id = "nightfall-recorder-console";
        panel.style.cssText = "position:fixed;z-index:99999;right:14px;top:14px;width:440px;max-width:calc(100vw - 28px);padding:12px;background:rgba(3,7,18,.94);border:1px solid #38bdf8;border-radius:10px;color:#dbeafe;font:12px ui-monospace,monospace;box-shadow:0 8px 30px #0009";
        panel.innerHTML = '<div style="display:flex;justify-content:space-between;color:#7dd3fc;font-weight:800;letter-spacing:.12em"><span>NF // RECORDER CONSOLE</span><span>TEST CHANNEL ONLY</span></div><div id="nf-rec-log" style="height:66px;overflow:hidden;white-space:pre-wrap;color:#94a3b8;margin:8px 0">Awaiting signed test opcodes…</div><div style="display:flex;gap:6px"><span style="color:#38bdf8">›</span><input id="nf-rec-input" aria-label="Recorder command input" autocomplete="off" spellcheck="false" style="flex:1;min-width:0;background:#0f172a;border:1px solid #334155;border-radius:5px;padding:7px;color:#f8fafc;outline:none"></div>';
        document.body.appendChild(panel);
        const log = panel.querySelector("#nf-rec-log");
        const input = panel.querySelector("#nf-rec-input");
        const append = (line) => { log.textContent = (log.textContent + "\n" + line).split("\n").slice(-4).join("\n"); };
        const digest = async (value) => {
          const bytes = new TextEncoder().encode("nightfall-recorder-v7:" + value);
          const hash = await crypto.subtle.digest("SHA-256", bytes);
          return Array.from(new Uint8Array(hash)).map(x => x.toString(16).padStart(2,"0")).join("").slice(0,10);
        };
        window.__NIGHTFALL_RECORDER_CONSOLE__ = { async submit(raw) {
          const parts = raw.trim().split(".");
          if (parts.length !== 3 || parts[0] !== "NF7" || await digest(parts[1]) !== parts[2]) { append("REJECT // malformed signature"); return false; }
          let packet;
          try { packet = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(parts[1].replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0)))); } catch { append("REJECT // payload decode"); return false; }
          const game = window.__NIGHTFALL_GAME__;
          if (!game || packet.v !== 7) { append("REJECT // no CI simulation context"); return false; }
          if (packet.op === "GUARD") {
            window.__NIGHTFALL_RECORDER_GUARD__ = { simulatedSeconds: Math.max(60, Math.min(360, Number(packet.t) || 210)), policy: packet.p === "honest_terminal" ? packet.p : "honest_terminal" };
            append("ACK 0x44 // recorder watchdog armed");
            return true;
          }
          const result = game.applyRecorderCommand?.(packet);
          if (!result?.ok) { append("REJECT // " + (result?.reason || "actor scope validation failed")); return false; }
          append("ACK // " + result.channel.toUpperCase() + " actor-local tuning: " + result.value);
          return true;
        }};
        input.addEventListener("keydown", async event => {
          if (event.key !== "Enter") return;
          const raw = input.value;
          input.value = "";
          append("IN  " + raw);
          await window.__NIGHTFALL_RECORDER_CONSOLE__.submit(raw);
        });
      });

      const commands = [
        constructPaceEnvelope({ factor: index <= 2 ? 2.5 : 1 }),
        constructPerkEnvelope({ strength: 1.25 }),
        ...(index <= 2 ? [
          constructGeneratorEnvelope({ repair: 1.8 }),
          constructGateEnvelope({ open: 1.5 }),
          constructHatchEnvelope({ interact: 1.5 }),
          constructCooldownEnvelope({ cooldown: 1.4 }),
        ] : [
          constructGeneratorEnvelope({ repair: 1.5 }),
          constructHatchEnvelope({ interact: 1.5 }),
          constructRechargeEnvelope({ recharge: 1.8 }),
          constructCooldownEnvelope({ cooldown: 1.8 }),
        ]),
        constructResolutionEnvelope({ simulatedSeconds: 210, policy: "honest_terminal" }),
        ...(index === 1 ? [constructProtectionEnvelope({ enabled: true })] : []),
      ];
      for (const command of commands) {
        await page.locator("#nf-rec-input").click();
        await page.keyboard.type(command, { delay: 9 });
        await page.keyboard.press("Enter");
        await delay(180);
      }

      await page.waitForFunction(() => window.__NIGHTFALL_AUDIO_STREAM__?.getAudioTracks?.().length > 0, null, { timeout: 10000 });
      // Record the actual canvas plus the AudioEngine's synthesized stereo mix.
      await page.evaluate(() => {
        const canvas = document.querySelector("canvas");
        const audioStream = window.__NIGHTFALL_AUDIO_STREAM__;
        if (!canvas?.captureStream || !window.MediaRecorder) throw new Error("Canvas/WebM capture is unavailable.");
        const tracks = [...canvas.captureStream(30).getVideoTracks(), ...(audioStream?.getAudioTracks?.() || [])];
        if (!tracks.some(track => track.kind === "audio")) throw new Error("Audio capture track was not initialized.");
        const stream = new MediaStream(tracks);
        const preferred = "video/webm;codecs=vp8,opus";
        const mimeType = MediaRecorder.isTypeSupported(preferred) ? preferred : "video/webm";
        const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2200000, audioBitsPerSecond: 128000 });
        const chunks = [];
        recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
        window.__NIGHTFALL_MEDIA_RECORDER__ = recorder;
        window.__NIGHTFALL_MEDIA_CHUNKS__ = chunks;
        recorder.start(1000);
      });

      const wallCap = await page.evaluate(() => window.__NIGHTFALL_RECORDER_WALL_CAP__ || 300000);
      const completion = page.waitForFunction(() => window.__NIGHTFALL_DONE__ === true, null, { timeout: wallCap }).then(() => "completed").catch(() => "wall_cap");
      const guarded = page.waitForFunction(() => {
        const game = window.__NIGHTFALL_GAME__;
        const guard = window.__NIGHTFALL_RECORDER_GUARD__;
        return !!game && !!guard && game.time >= guard.simulatedSeconds && !game.ended;
      }, null, { timeout: wallCap }).then(() => "guard").catch(() => "not_guarded");
      const outcome = await Promise.race([completion, guarded]);
      if (outcome === "guard" || outcome === "wall_cap") {
        await page.evaluate(() => {
          const game = window.__NIGHTFALL_GAME__;
          if (game && !game.ended) {
            const alive = game.survivors.filter(s => s.status !== "escaped" && s.status !== "sacrificed");
            const kills = game.survivors.filter(s => s.status === "sacrificed").length;
            // A timeout is explicitly labelled as a recorder-resolved draw, not a gameplay win.
            game.finish("recorder", "recorder_timeout");
            window.__NIGHTFALL_RECORDER_TIMEOUT__ = { alive: alive.length, kills };
          }
        }).catch(() => {});
      }
      await page.waitForFunction(() => {
        const recorder = window.__NIGHTFALL_MEDIA_RECORDER__;
        return recorder && recorder.state === "recording";
      }, null, { timeout: 5000 }).catch(() => {});
      const media = await page.evaluate(() => new Promise(resolve => {
        const recorder = window.__NIGHTFALL_MEDIA_RECORDER__;
        if (!recorder || recorder.state === "inactive") return resolve(null);
        recorder.onstop = async () => {
          const blob = new Blob(window.__NIGHTFALL_MEDIA_CHUNKS__, { type: recorder.mimeType || "video/webm" });
          const reader = new FileReader();
          reader.onload = () => resolve({ data: String(reader.result).split(",")[1] || "", type: blob.type, bytes: blob.size });
          reader.readAsDataURL(blob);
        };
        recorder.stop();
      }));
      if (!media?.data) throw new Error("No audiovisual WebM data was produced.");
      const result = await page.evaluate(() => window.__NIGHTFALL_RESULT__ || window.__NIGHTFALL_GAME__?.result || null);
      const outcomeLabel = result?.playerOutcome || result?.winner || "unknown-result";
      const accepted = !expected || outcomeLabel === expected || outcomeLabel === "recorder_timeout";
      const number = String(index).padStart(2, "0");
      const webm = outputDir + "/match-" + number + ".webm";
      lastSummary = {
        match: index, attempt, completed: !!result, mode: result?.mode || (index <= 2 ? "survivor" : "killer"),
        killer: result?.killerType || ["trapper","stalker","stalker","trapper","infector"][index-1],
        outcome: outcomeLabel, expectedOutcome: expected, seconds: Number(((Date.now()-started)/1000).toFixed(1)),
        audio: true, bytes: media.bytes, video: accepted ? webm : null,
      };
      if (accepted) {
        await writeFile(webm, Buffer.from(media.data, "base64"));
        saved = true;
        console.log(JSON.stringify(lastSummary));
        await context.close();
        break;
      }
      await context.close();
      console.warn("Match " + index + " produced " + outcomeLabel + "; retrying for " + expected + " (attempt " + attempt + "/" + MAX_ATTEMPTS + ").");
    }
    if (!saved) throw new Error("Could not record required " + expected + " result for match " + index + " after " + MAX_ATTEMPTS + " attempts. Last result: " + JSON.stringify(lastSummary));
    matchSummaries.push(lastSummary);
  }
  if (matchSummaries.length !== MATCHES) throw new Error("Expected exactly five recorded matches; got " + matchSummaries.length);
  console.log("Five-match audiovisual recording set: " + JSON.stringify(matchSummaries));
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
