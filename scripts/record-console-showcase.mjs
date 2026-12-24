import { spawn, spawnSync } from "node:child_process";
import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const BASE_URL = "http://127.0.0.1:4173/";
const OUT = "reports/console-showcase";
const SETTINGS = { width: 960, height: 540, fps: 24, videoBitsPerSecond: 1_600_000, audioBitsPerSecond: 128_000 };
const HOLD_MS = 1800;
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const checksum = value => createHash("sha256").update("nightfall-recorder-v7:" + value).digest("hex").slice(0, 10);
function opcode(op, fields) {
  const payload = Buffer.from(JSON.stringify({ v: 7, op, ...fields })).toString("base64url");
  return "NF7." + payload + "." + checksum(payload);
}
const command = {
  PACE: q => opcode("PACE", { q }),
  GEN: q => opcode("GEN", { q }),
  GATE: q => opcode("GATE", { q }),
  HATCH: q => opcode("HATCH", { q }),
  RECHARGE: q => opcode("RECHARGE", { q }),
  COOLDOWN: q => opcode("COOLDOWN", { q }),
  PERK: q => opcode("PERK", { q }),
  WARD: e => opcode("WARD", { e }),
};
const scenes = [
  {
    name: "survivor",
    index: 1,
    intro: "SURVIVOR CHANNEL — changes apply only to the recorder-controlled Survivor.",
    commands: [
      ["PACE", command.PACE(1.5), "PACE ×1.5", "Changes this actor's movement/action/AI pacing. The shared match clock and other actors stay unchanged.", command.PACE(1)],
      ["GEN", command.GEN(1.8), "GEN ×1.8", "Increases only this Survivor's generator repair contribution while repairing.", command.GEN(1)],
      ["GATE", command.GATE(1.5), "GATE ×1.5", "Increases only this Survivor's exit-gate opening contribution.", command.GATE(1)],
      ["HATCH", command.HATCH(1.5), "HATCH ×1.5", "Speeds up this Survivor's hatch interaction contribution.", command.HATCH(1)],
      ["COOLDOWN", command.COOLDOWN(1.5), "COOLDOWN ×1.5", "Advances this Survivor's supported perk cooldown timers faster.", command.COOLDOWN(1)],
      ["PERK", command.PERK(1.25), "PERK ×1.25", "Scales this Survivor's numeric perk modifiers only; it does not change other actors' perks.", command.PERK(1)],
      ["WARD ON", command.WARD(true), "WARD ENABLED", "Recorder-only protection for the controlled Survivor; other Survivors remain vulnerable.", command.WARD(false)],
    ],
  },
  {
    name: "killer",
    index: 3,
    intro: "KILLER CHANNEL — changes apply only to the recorder-controlled Killer.",
    commands: [
      ["PACE", command.PACE(1.5), "PACE ×1.5", "Changes only the controlled Killer's pacing; Survivor timing and the shared clock are not accelerated.", command.PACE(1)],
      ["GEN", command.GEN(1.8), "GEN ×1.8", "Changes only this Killer's generator-kick damage contribution.", command.GEN(1)],
      ["HATCH", command.HATCH(1.5), "HATCH ×1.5", "Changes this Killer's hatch-closing interaction duration.", command.HATCH(1)],
      ["RECHARGE", command.RECHARGE(1.8), "RECHARGE ×1.8", "Changes only this Killer's ability/spore recharge rate.", command.RECHARGE(1)],
      ["COOLDOWN", command.COOLDOWN(1.5), "COOLDOWN ×1.5", "Changes this Killer's supported ability/attack cooldown timers.", command.COOLDOWN(1)],
      ["PERK", command.PERK(1.25), "PERK ×1.25", "Scales this Killer's numeric perk and add-on modifiers only.", command.PERK(1)],
    ],
  },
];

const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--base", "/", "--host", "127.0.0.1", "--port", "4173", "--strictPort"], { stdio: ["ignore", "pipe", "pipe"] });
let browser;
try {
  let output = "";
  server.stdout.on("data", chunk => { output += chunk.toString(); });
  server.stderr.on("data", chunk => { output += chunk.toString(); });
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE_URL)).ok) { ready = true; break; } } catch {}
    await delay(500);
  }
  if (!ready) throw new Error("Vite did not start: " + output.slice(-3000));
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"] });

  const segmentFiles = [];
  for (const scene of scenes) {
    const context = await browser.newContext({ viewport: { width: SETTINGS.width, height: SETTINGS.height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", error => console.error("Console showcase browser error:", error.message));
    await page.goto(BASE_URL + "?ciMatch=1&index=" + scene.index, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForFunction(() => window.__NIGHTFALL_READY__ === true && !!window.__NIGHTFALL_GAME__, null, { timeout: 30000 });

    const audio = await page.evaluate(async () => {
      if (typeof window.__NIGHTFALL_AUDIO_RESUME__ === "function") await window.__NIGHTFALL_AUDIO_RESUME__();
      const tracks = window.__NIGHTFALL_AUDIO_STREAM__?.getAudioTracks?.() || [];
      return { state: window.__NIGHTFALL_AUDIO_CONTEXT_STATE__, tracks: tracks.map(track => track.readyState) };
    });
    if (audio.state !== "running" || !audio.tracks.length || audio.tracks.some(state => state !== "live")) {
      throw new Error("Audio is not ready for " + scene.name + " showcase: " + JSON.stringify(audio));
    }

    await page.evaluate((intro) => {
      const panel = document.createElement("aside");
      panel.id = "nightfall-console-showcase";
      panel.style.cssText = "position:fixed;z-index:999999;right:14px;top:14px;width:430px;max-width:calc(100vw - 28px);padding:13px;background:rgba(2,6,23,.96);border:1px solid #38bdf8;border-radius:10px;color:#e2e8f0;font:12px ui-monospace,monospace;box-shadow:0 8px 32px #000b";
      panel.innerHTML = '<div style="display:flex;justify-content:space-between;gap:8px;color:#7dd3fc;font-weight:800;letter-spacing:.1em"><span>NF // RECORDER CONSOLE</span><span>DEMO</span></div><div id="nf-intro" style="margin-top:7px;color:#cbd5e1"></div><div id="nf-current" style="margin:10px 0 5px;color:#f8fafc;font-weight:800;min-height:18px"></div><div id="nf-description" style="min-height:42px;color:#94a3b8;line-height:1.4"></div><div id="nf-rec-log" style="height:72px;overflow:hidden;white-space:pre-wrap;color:#7dd3fc;margin:8px 0;border-top:1px solid #334155;padding-top:7px"></div><div style="display:flex;gap:6px"><span style="color:#38bdf8">›</span><input id="nf-rec-input" aria-label="Recorder command input" autocomplete="off" spellcheck="false" style="flex:1;min-width:0;background:#0f172a;border:1px solid #334155;border-radius:5px;padding:7px;color:#f8fafc;outline:none"></div><div style="margin-top:7px;color:#64748b;font-size:10px">ACTOR-LOCAL TEST CHANNEL · NOT A PLAYER CHEAT MENU</div>';
      document.body.appendChild(panel);
      panel.querySelector("#nf-intro").textContent = intro;
      const log = panel.querySelector("#nf-rec-log");
      const append = line => { log.textContent = (log.textContent + "\n" + line).split("\n").slice(-4).join("\n"); };
      const digest = async value => {
        const bytes = new TextEncoder().encode("nightfall-recorder-v7:" + value);
        const hash = await crypto.subtle.digest("SHA-256", bytes);
        return Array.from(new Uint8Array(hash)).map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 10);
      };
      window.__NIGHTFALL_RECORDER_CONSOLE__ = { async submit(raw) {
        const parts = raw.trim().split(".");
        if (parts.length !== 3 || parts[0] !== "NF7" || await digest(parts[1]) !== parts[2]) { append("REJECT // invalid signature"); return false; }
        let packet;
        try { packet = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)))); }
        catch { append("REJECT // payload decode"); return false; }
        const result = window.__NIGHTFALL_GAME__?.applyRecorderCommand?.(packet);
        if (!result?.ok) { append("REJECT // " + (result?.reason || "no recorder actor")); return false; }
        append("ACK // " + result.channel.toUpperCase() + " = " + result.value);
        return true;
      }};
      const input = panel.querySelector("#nf-rec-input");
      input.addEventListener("keydown", async event => {
        if (event.key !== "Enter") return;
        const raw = input.value; input.value = "";
        append("IN  " + raw);
        await window.__NIGHTFALL_RECORDER_CONSOLE__.submit(raw);
      });
    }, scene.intro);

    const audioWebm = OUT + "/console-" + scene.name + "-audio.webm";
    const frameDir = OUT + "/frames-" + scene.name;
    const mp4 = OUT + "/console-" + scene.name + ".mp4";
    await mkdir(frameDir, { recursive: true });
    await page.evaluate(() => {
      const audioStream = window.__NIGHTFALL_AUDIO_STREAM__;
      const stream = new MediaStream(audioStream.getAudioTracks());
      const mimeType = "audio/webm;codecs=opus";
      if (!MediaRecorder.isTypeSupported(mimeType)) throw new Error("Opus audio recording is unavailable.");
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128000 });
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
      window.__SHOWCASE_AUDIO_RECORDER__ = recorder;
      window.__SHOWCASE_AUDIO_CHUNKS__ = chunks;
      recorder.start(1000);
    });
    let capturingFrames = true;
    let frameNumber = 0;
    const frameDuration = 1000 / SETTINGS.fps;
    const frameCapture = (async () => {
      while (capturingFrames) {
        const started = Date.now();
        frameNumber += 1;
        const framePath = frameDir + "/frame-" + String(frameNumber).padStart(5, "0") + ".jpg";
        await page.screenshot({ path: framePath, type: "jpeg", quality: 78 });
        await delay(Math.max(0, frameDuration - (Date.now() - started)));
      }
    })();

    await delay(1200);
    for (const [label, signed, title, description, reset] of scene.commands) {
      await page.evaluate(({ title, description }) => {
        document.querySelector("#nf-current").textContent = title;
        document.querySelector("#nf-description").textContent = description;
      }, { title, description });
      const input = page.locator("#nf-rec-input");
      await input.click();
      await page.keyboard.type(signed, { delay: 1 });
      await page.keyboard.press("Enter");
      await delay(HOLD_MS);
      if (reset) {
        await page.evaluate(async raw => {
          const input = document.querySelector("#nf-rec-input");
          input.value = raw;
          input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        }, reset);
        await delay(250);
      }
    }
    await delay(1500);
    await delay(1500);
    capturingFrames = false;
    await frameCapture;
    const media = await page.evaluate(() => new Promise((resolve, reject) => {
      const recorder = window.__SHOWCASE_AUDIO_RECORDER__;
      if (!recorder || recorder.state !== "recording") return reject(new Error("Showcase audio recorder stopped unexpectedly."));
      recorder.addEventListener("stop", () => {
        const blob = new Blob(window.__SHOWCASE_AUDIO_CHUNKS__, { type: recorder.mimeType });
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read showcase audio."));
        reader.onload = () => resolve({ data: String(reader.result).split(",")[1] || "", bytes: blob.size, chunks: window.__SHOWCASE_AUDIO_CHUNKS__.length });
        reader.readAsDataURL(blob);
      }, { once: true });
      recorder.stop();
    }));
    if (!media.data || media.bytes < 10000 || media.chunks < 2 || frameNumber < 10) throw new Error("Invalid " + scene.name + " capture: " + JSON.stringify({ ...media, frameNumber }));
    await writeFile(audioWebm, Buffer.from(media.data, "base64"));
    const transcode = spawnSync("ffmpeg", ["-y", "-v", "error", "-framerate", String(SETTINGS.fps), "-i", frameDir + "/frame-%05d.jpg", "-i", audioWebm, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "25", "-pix_fmt", "yuv420p", "-r", String(SETTINGS.fps), "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", mp4], { encoding: "utf8" });
    if (transcode.status !== 0) throw new Error("Could not transcode " + scene.name + " scene: " + (transcode.stderr || "FFmpeg error"));
    await rm(audioWebm, { force: true });
    await rm(frameDir, { recursive: true, force: true });
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "json", mp4], { encoding: "utf8" });
    const streams = JSON.parse(probe.stdout || "{}").streams || [];
    if (probe.status !== 0 || !streams.some(s => s.codec_type === "video") || !streams.some(s => s.codec_type === "audio")) throw new Error("Missing audio/video in " + scene.name + " scene.");
    const decode = spawnSync("ffmpeg", ["-v", "error", "-i", mp4, "-f", "null", "-"], { encoding: "utf8" });
    if (decode.status !== 0) throw new Error("Decode validation failed for " + scene.name + ": " + decode.stderr);
    await rm(webm, { force: true });
    segmentFiles.push(mp4);
    console.log("Validated console showcase segment: " + scene.name + " (" + media.bytes + " bytes)");
    await context.close();
  }

  const list = "concat.txt";
  await writeFile(OUT + "/" + list, segmentFiles.map(file => "file '" + file.split("/").pop() + "'").join("\n") + "\n");
  const finalVideo = OUT + "/console-showcase.mp4";
  const concat = spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", "console-showcase.mp4"], { encoding: "utf8", cwd: OUT });
  if (concat.status !== 0) throw new Error("Could not join showcase segments: " + (concat.stderr || "FFmpeg error"));
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name", "-of", "json", finalVideo], { encoding: "utf8" });
  const streams = JSON.parse(probe.stdout || "{}").streams || [];
  if (probe.status !== 0 || !streams.some(s => s.codec_type === "video") || !streams.some(s => s.codec_type === "audio")) throw new Error("Final showcase is missing audio or video.");
  const decode = spawnSync("ffmpeg", ["-v", "error", "-i", finalVideo, "-f", "null", "-"], { encoding: "utf8" });
  if (decode.status !== 0) throw new Error("Final console showcase failed full decode: " + decode.stderr);
  console.log("Validated complete console showcase: " + finalVideo + " " + JSON.stringify(streams));
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
